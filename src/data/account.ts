import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { accountKey, accountUrl } from "./account-config";
import { analysisOperations, analysisSchema } from "./analyses";
import { db, snapshot, WorkspaceDB, workspaceOperations } from "./db";
import {
  claimSchema,
  eventSchema,
  fileSchema,
  newId,
  policySchema,
  storeSchema,
  supplierSchema,
  type Evidence,
  type Store,
} from "../domain/model";
import type { WorkspaceAccess, WorkspaceOperations } from "./workspace-access";

export const accountAuth =
  accountUrl && accountKey
    ? createClient(accountUrl, accountKey, { auth: { flowType: "pkce" } })
    : null;

const snapshotSchema = z.object({
  store: storeSchema,
  suppliers: z.array(supplierSchema),
  policies: z.array(policySchema),
  claims: z.array(claimSchema),
  files: z.array(fileSchema),
  events: z.array(eventSchema),
  settings: z
    .array(z.object({ key: z.string(), value: z.string() }))
    .default([]),
});
const rowSchema = z.object({
  owner_id: z.uuid(),
  workspace_id: z.string(),
  revision: z.number().int().nonnegative(),
  importing: z.boolean(),
  snapshot: snapshotSchema,
});
export type AccountRow = z.infer<typeof rowSchema>;

export function accountData(row: AccountRow) {
  return {
    ...row.snapshot,
    files: row.snapshot.files.map((file): Evidence => ({
      ...file,
      storedInAccount: true,
    })),
  };
}

function emptySnapshot(store: Store) {
  return snapshotSchema.parse({
    store,
    suppliers: [],
    policies: [],
    claims: [],
    files: [],
    events: [],
  });
}

async function digest(blob: Blob) {
  return new Uint8Array(
    await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
  ).join(",");
}

export function accountRepository(owner: string) {
  if (!accountAuth || !accountUrl || !accountKey)
    throw Error("Account storage is unavailable.");
  const auth = accountAuth;
  const client = createClient(accountUrl, accountKey, {
    accessToken: async () => {
      const { data, error } = await auth.auth.getSession();
      if (error || data.session?.user.id !== owner)
        throw Error("The account changed. Sign in again.");
      return data.session.access_token;
    },
  });
  const bucket = client.storage.from("claimpilot-evidence");
  const objectPath = (id: string, file: string) =>
    owner + "/" + id + "/" + file;
  async function rpc(name: string, args: Record<string, unknown>) {
    const { data, error } = await client.rpc(name, args);
    if (error) throw Error(error.message);
    return data;
  }
  function parseRow(value: unknown) {
    const row = rowSchema.parse(Array.isArray(value) ? value[0] : value);
    if (row.owner_id !== owner || row.snapshot.store.id !== row.workspace_id) {
      throw Error("Workspace ownership could not be verified.");
    }
    return row;
  }
  async function rows() {
    const { data, error } = await client
      .from("account_workspaces")
      .select("owner_id,workspace_id,revision,importing,snapshot")
      .eq("owner_id", owner)
      .order("updated_at", { ascending: false });
    if (error) throw Error(error.message);
    return data.map(parseRow);
  }
  async function openEvidence(id: string, file: string) {
    const { data, error } = await bucket.download(objectPath(id, file));
    if (error)
      throw Error("Could not download the original evidence. " + error.message);
    return data;
  }
  async function upload(
    id: string,
    file: string,
    content: Blob,
    mimeType: string,
  ) {
    await rpc("claimpilot_reserve_evidence", { p_id: id, p_file: file });
    const { error } = await bucket.upload(objectPath(id, file), content, {
      contentType: mimeType,
      upsert: false,
    });
    if (error) {
      // A lost response or an interrupted import may have already uploaded these bytes.
      try {
        const existing = await openEvidence(id, file);
        if (
          existing.size === content.size &&
          (await digest(existing)) === (await digest(content))
        )
          return;
      } catch {
        // Surface the original storage error.
      }
      throw Error("Evidence upload failed. " + error.message);
    }
  }
  async function discard(id: string, file: string) {
    await rpc("claimpilot_retire_evidence", { p_id: id, p_file: file });
    const { error } = await bucket.remove([objectPath(id, file)]);
    if (error) throw Error(error.message);
    await rpc("claimpilot_release_evidence", { p_id: id, p_file: file });
  }
  async function cleanupRetired(id: string) {
    const { data, error } = await client
      .from("account_evidence_slots")
      .select("evidence_id")
      .eq("owner_id", owner)
      .eq("workspace_id", id)
      .eq("removing", true);
    if (error) throw Error(error.message);
    for (const file of data) await discard(id, file.evidence_id);
  }
  async function save(row: AccountRow, next: z.infer<typeof snapshotSchema>) {
    return parseRow(
      await rpc("claimpilot_save_workspace", {
        p_id: row.workspace_id,
        p_expected: row.revision,
        p_snapshot: next,
      }),
    );
  }
  async function create(store: Store, importing = false) {
    return parseRow(
      await rpc("claimpilot_create_workspace", {
        p_id: store.id,
        p_snapshot: emptySnapshot(store),
        p_importing: importing,
      }),
    );
  }
  async function importLocal(store: Store) {
    if (store.isDemo)
      throw Error("The sample store is available separately on every device.");
    const id = store.id;
    const [source, settings] = await db.transaction(
      "r",
      db.tables,
      async () =>
        [
          await snapshot(store),
          await db.settings
            .where("key")
            .startsWith(id + "/analysis/")
            .toArray(),
        ] as const,
    );
    if (source.files.length > 15)
      throw Error(
        "This workspace exceeds the free pilot limit of 15 original attachments per account.",
      );
    const row = await create(store, true);
    const keep = new Set(source.files.map((file) => file.id));
    const { data, error } = await client
      .from("account_evidence_slots")
      .select("evidence_id")
      .eq("owner_id", owner)
      .eq("workspace_id", id);
    if (error) throw Error(error.message);
    for (const file of data) {
      if (!keep.has(file.evidence_id)) await discard(id, file.evidence_id);
    }
    for (const file of source.files) {
      if (!file.content)
        throw Error("An original file is missing: " + file.fileName);
      await upload(id, file.id, file.content, file.mimeType);
    }
    return save(row, snapshotSchema.parse({ ...source, settings }));
  }
  async function remove(row: AccountRow) {
    const empty = await save(row, emptySnapshot(row.snapshot.store));
    const { data, error } = await client
      .from("account_evidence_slots")
      .select("evidence_id")
      .eq("owner_id", owner)
      .eq("workspace_id", row.workspace_id);
    if (error) throw Error(error.message);
    for (const file of data) await discard(row.workspace_id, file.evidence_id);
    await rpc("claimpilot_delete_workspace", {
      p_id: row.workspace_id,
      p_expected: empty.revision,
    });
  }
  function access(
    row: AccountRow,
    updated: (row: AccountRow, warning?: string) => void,
  ): WorkspaceAccess {
    const source = row.snapshot;
    const id = row.workspace_id;
    return {
      account: true,
      openEvidence: (file: Evidence) => openEvidence(id, file.id),
      async write(operation) {
        if (typeof navigator !== "undefined" && navigator.onLine === false)
          throw Error("Reconnect to save this change to your account.");
        // Use the same mutations and validators as local workspaces. This database
        // is in memory and belongs only to this operation.
        const { IDBFactory, IDBKeyRange } = await import("fake-indexeddb");
        const memory = new WorkspaceDB("account-operation", {
          indexedDB: new IDBFactory(),
          IDBKeyRange,
        });
        const operations: WorkspaceOperations = {
          ...workspaceOperations(memory),
          ...analysisOperations(memory),
        };
        const retained = new Set(source.files.map((file) => file.id));
        const pending: string[] = [];
        let saved = false;
        try {
          await memory.transaction("rw", memory.tables, async () => {
            await memory.stores.add(source.store);
            await memory.suppliers.bulkAdd(source.suppliers);
            await memory.policies.bulkAdd(source.policies);
            await memory.claims.bulkAdd(source.claims);
            await memory.events.bulkAdd(source.events);
            await memory.evidence.bulkAdd(accountData(row).files);
            await memory.settings.bulkAdd(source.settings);
          });
          const result = await operation(operations, memory);
          const changed = await operations.snapshot(source.store);
          for (const file of changed.files) {
            if (retained.has(file.id)) continue;
            if (!file.content)
              throw Error("The new evidence file is unavailable.");
            pending.push(file.id);
            await upload(id, file.id, file.content, file.mimeType);
          }
          const settings = await memory.settings
            .where("key")
            .startsWith(id + "/analysis/")
            .toArray();
          const next = await save(
            row,
            snapshotSchema.parse({ ...changed, settings }),
          );
          saved = true;
          updated(next);
          try {
            await cleanupRetired(id);
          } catch {
            updated(
              next,
              "Changes saved. File cleanup will retry on the next save.",
            );
          }
          return result;
        } catch (error) {
          if (!saved) {
            for (const file of pending) {
              // The server refuses retirement if the save succeeded but its response was lost.
              await discard(id, file).catch(() => {});
            }
          }
          throw error;
        } finally {
          memory.close();
        }
      },
    };
  }
  return { rows, create, importLocal, remove, access };
}

export function accountAnalyses(row: AccountRow, targetId: string) {
  return row.snapshot.settings
    .filter(({ key }) =>
      key.startsWith(row.workspace_id + "/analysis/" + targetId + "/"),
    )
    .map(({ value }) => analysisSchema.parse(JSON.parse(value)))
    .sort((a, b) => b.at.localeCompare(a.at));
}

export function newAccountStore(name: string, currency: Store["currency"]) {
  return storeSchema.parse({
    id: newId(),
    name,
    currency,
    isDemo: false,
    createdAt: new Date().toISOString(),
  });
}
