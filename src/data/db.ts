import Dexie, { type DexieOptions, type Table } from "dexie";
import { z } from "zod";
import {
  claimSchema,
  day,
  eventSchema,
  fieldsSchema,
  fileSchema,
  isoNow,
  localDay,
  newId,
  policySchema,
  storeSchema,
  supplierSchema,
  type Audit,
  type Claim,
  type Evidence,
  type Fields,
  type Policy,
  type Store,
  type Supplier,
} from "../domain/model";
import {
  checkTransition,
  closed,
  readiness,
  type Transition,
} from "../domain/rules";

export class WorkspaceDB extends Dexie {
  stores!: Table<Store, string>;
  suppliers!: Table<Supplier, string>;
  policies!: Table<Policy, string>;
  claims!: Table<Claim, string>;
  evidence!: Table<Evidence, string>;
  events!: Table<Audit, string>;
  settings!: Table<{ key: string; value: string }, string>;
  constructor(name = "claimpilot-workspace", options?: DexieOptions) {
    super(name, options);
    this.version(1).stores({
      stores: "id",
      suppliers: "id,storeId",
      policies: "id,supplierId",
      claims:
        "id,storeId,supplierId,[storeId+caseNumber],status,followUpDueDate",
      evidence: "id,claimId",
      events: "id,claimId",
      settings: "key",
    });
    this.version(2)
      .stores({
        claims:
          "id,storeId,supplierId,&[storeId+caseNumber],status,followUpDueDate",
      })
      .upgrade((tx) =>
        tx
          .table("claims")
          .toCollection()
          .modify((c) => {
            c.revision ??= 0;
          }),
      );
  }
}
export const db = new WorkspaceDB();
export function audit(
  claimId: string,
  kind: Audit["kind"],
  notes: string,
  extra: Partial<Audit> = {},
): Audit {
  return eventSchema.parse({
    id: newId(),
    claimId,
    kind,
    at: isoNow(),
    date: localDay(),
    notes,
    amountMinor: null,
    currency: null,
    quantity: null,
    ...extra,
  });
}
export function latestPolicy(policies: Policy[], supplierId: string) {
  return policies
    .filter((p) => p.supplierId === supplierId && p.approved)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}
export async function validateFile(file: Blob, category: string) {
  if (!file.size || file.size > 10485760)
    throw Error("Choose a non-empty file up to 10 MB.");
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const starts = (prefix: number[]) => prefix.every((v, i) => bytes[i] === v);
  const mime = starts([37, 80, 68, 70, 45])
    ? "application/pdf"
    : starts([137, 80, 78, 71, 13, 10, 26, 10])
      ? "image/png"
      : starts([255, 216, 255])
        ? "image/jpeg"
        : null;
  if (!mime || mime !== file.type)
    throw Error("File contents must match a JPEG, PNG or PDF.");
  if (category === "defect_photo" && mime === "application/pdf")
    throw Error("Choose a JPEG or PNG for a defect photo.");
  return mime;
}
export interface Data {
  store: Store;
  suppliers: Supplier[];
  policies: Policy[];
  claims: Claim[];
  files: Evidence[];
  events: Audit[];
}
const backup = z.object({
  schemaVersion: z.literal(1),
  store: storeSchema,
  suppliers: z.array(supplierSchema),
  claims: z.array(claimSchema),
  policies: z.array(policySchema),
  events: z.array(eventSchema),
  manifest: z.array(fileSchema),
});
export function backupData(d: Data) {
  return backup.parse({
    ...d,
    schemaVersion: 1,
    manifest: d.files.map((f) => fileSchema.parse(f)),
  });
}
export function workspaceOperations(db: WorkspaceDB) {
  const tables = [
    db.stores,
    db.suppliers,
    db.policies,
    db.claims,
    db.evidence,
    db.events,
    db.settings,
  ];
  async function selectStore(id: string) {
    if (!(await db.stores.get(id))) throw Error("Workspace no longer exists.");
    await db.settings.put({ key: "active", value: id });
  }
  async function createStore(name: string, code: Store["currency"]) {
    const s = storeSchema.parse({
      id: newId(),
      name,
      currency: code,
      isDemo: false,
      createdAt: isoNow(),
    });
    await db.transaction("rw", [db.stores, db.settings], async () => {
      await db.stores.add(s);
      await selectStore(s.id);
    });
    return s;
  }
  async function saveSupplier(s: Supplier) {
    await db.transaction("rw", [db.stores, db.suppliers], async () => {
      if (!(await db.stores.get(s.storeId)))
        throw Error("Workspace was removed.");
      await db.suppliers.put(supplierSchema.parse(s));
    });
  }
  async function deleteSupplier(s: Supplier) {
    await db.transaction(
      "rw",
      [db.claims, db.suppliers, db.policies],
      async () => {
        if (await db.claims.where("supplierId").equals(s.id).count())
          throw Error(
            "Claims still reference this supplier. Keep it for their history.",
          );
        await db.policies.where("supplierId").equals(s.id).delete();
        await db.suppliers.delete(s.id);
      },
    );
  }
  async function savePolicy(p: Policy) {
    await db.transaction("rw", [db.suppliers, db.policies], async () => {
      if (!(await db.suppliers.get(p.supplierId)))
        throw Error("Supplier was removed.");
      await db.policies.add(policySchema.parse(p));
    });
  }
  async function checked(c: Claim) {
    const current = await db.claims.get(c.id);
    if (!current || current.revision !== c.revision)
      throw Error(
        "This case changed in another view. Review the latest version and retry.",
      );
    return current;
  }
  async function patch(c: Claim, values: Partial<Claim>, e: Audit) {
    await db.claims.put(
      claimSchema.parse({
        ...c,
        ...values,
        updatedAt: isoNow(),
        revision: c.revision + 1,
      }),
    );
    await db.events.add(e);
  }
  async function createClaim(store: Store, input: Fields) {
    const fields = fieldsSchema.parse(input);
    return db.transaction("rw", tables, async () => {
      const supplier = await db.suppliers.get(fields.supplierId);
      if (supplier?.storeId !== store.id)
        throw Error("Select a supplier in this workspace.");
      const all = await db.claims.where("storeId").equals(store.id).toArray(),
        counter =
          Math.max(
            0,
            ...all.map((c) => Number(c.caseNumber.split("-").at(-1)) || 0),
          ) + 1;
      const now = isoNow(),
        c = claimSchema.parse({
          ...fields,
          id: newId(),
          storeId: store.id,
          caseNumber:
            "CP-" + now.slice(0, 4) + "-" + String(counter).padStart(4, "0"),
          policyVersionId:
            latestPolicy(
              await db.policies
                .where("supplierId")
                .equals(supplier.id)
                .toArray(),
              supplier.id,
            )?.id ?? null,
          status: "draft",
          packetBody: null,
          followUpDueDate: null,
          createdAt: now,
          updatedAt: now,
          isDemo: store.isDemo,
        });
      await db.claims.add(c);
      await db.events.add(audit(c.id, "created", "Case opened locally"));
      return c;
    });
  }
  async function editClaim(
    c: Claim,
    input: Partial<Fields> | Pick<Claim, "packetBody">,
    kind: Audit["kind"] = "edited",
    note = "Case details updated",
  ) {
    await db.transaction("rw", tables, async () => {
      const current = await checked(c);
      if (closed(current.status))
        throw Error("Closed case records are read-only.");
      if ("supplierId" in input && input.supplierId !== current.supplierId)
        throw Error("Create a separate case to change supplier.");
      if (
        "currency" in input &&
        input.currency !== current.currency &&
        current.status !== "draft"
      )
        throw Error("Currency can only change on a draft.");
      await patch(current, input, audit(c.id, kind, note));
    });
  }
  async function adoptPolicy(c: Claim, p: Policy) {
    await db.transaction("rw", tables, async () => {
      await checked(c);
      if (
        !["draft", "ready", "needs_evidence"].includes(c.status) ||
        !(await db.policies.get(p.id))?.approved ||
        p.supplierId !== c.supplierId
      )
        throw Error("Select an approved policy for this open intake.");
      await patch(
        c,
        { policyVersionId: p.id, customConfirmed: false, status: "draft" },
        audit(c.id, "edited", "Selected policy " + p.versionLabel),
      );
    });
  }
  async function addEvidence(
    c: Claim,
    file: File,
    category: Evidence["category"],
    evidenceId: string = newId(),
  ) {
    const mimeType = await validateFile(file, category);
    const meta = fileSchema.parse({
      id: evidenceId,
      claimId: c.id,
      category,
      fileName: file.name,
      mimeType,
      sizeBytes: file.size,
      uploadedAt: isoNow(),
      verifiedByUser: false,
    });
    await db.transaction("rw", tables, async () => {
      await checked(c);
      if (closed(c.status)) throw Error("Case is closed.");
      if ((await db.evidence.where("claimId").equals(c.id).count()) >= 10)
        throw Error("Maximum 10 attachments per case.");
      await db.evidence.add({ ...meta, content: file });
      await patch(c, {}, audit(c.id, "evidence_added", file.name));
    });
  }
  async function updateEvidence(c: Claim, f: Evidence, remove: boolean) {
    await db.transaction("rw", tables, async () => {
      await checked(c);
      const current = await db.evidence.get(f.id);
      if (closed(c.status) || current?.claimId !== c.id)
        throw Error("Attachment cannot be changed.");
      if (remove) await db.evidence.delete(f.id);
      else
        await db.evidence.update(f.id, {
          verifiedByUser: !current.verifiedByUser,
        });
      await patch(
        c,
        {},
        audit(
          c.id,
          remove ? "evidence_removed" : "evidence_verified",
          (remove
            ? "Removed "
            : current.verifiedByUser
              ? "Unverified "
              : "Verified ") + f.fileName,
        ),
      );
    });
  }
  async function transition(c: Claim, t: Transition) {
    await db.transaction("rw", tables, async () => {
      await checked(c);
      const r = readiness(
        c,
        c.policyVersionId
          ? await db.policies.get(c.policyVersionId)
          : undefined,
        await db.evidence.where("claimId").equals(c.id).toArray(),
      );
      checkTransition(
        c,
        t,
        r.state,
        await db.events.where("claimId").equals(c.id).sortBy("at"),
      );
      const kinds: Partial<Record<Claim["status"], Audit["kind"]>> = {
        submitted: "externally_submitted",
        approved_pending_fulfillment: "approved",
        rejected: "rejected",
        withdrawn: "withdrawn",
        resolved: t.fulfillment,
      };
      const kind =
        kinds[t.to] ??
        (["awaiting_supplier", "needs_more_info"].includes(t.to)
          ? "supplier_responded"
          : "note");
      const event = audit(
        c.id,
        kind,
        t.notes || "Workflow updated to " + t.to.replaceAll("_", " "),
        {
          date: t.date,
          channel: t.channel ?? "",
          reference: t.reference ?? "",
          amountMinor: kind === "credit_received" ? t.amountMinor : null,
          quantity: kind === "replacement_received" ? t.quantity : null,
          currency: kind === "credit_received" ? c.currency : null,
        },
      );
      await patch(
        c,
        {
          status: t.to,
          followUpDueDate: closed(t.to)
            ? null
            : t.followUp === undefined
              ? c.followUpDueDate
              : t.followUp,
        },
        event,
      );
    });
  }
  async function schedule(c: Claim, due: string | null) {
    await db.transaction("rw", tables, async () => {
      await checked(c);
      if (
        closed(c.status) ||
        !(await db.events
          .where("claimId")
          .equals(c.id)
          .filter((e) => e.kind === "externally_submitted")
          .count())
      )
        throw Error(
          "Record external submission before scheduling a follow-up.",
        );
      await patch(
        c,
        { followUpDueDate: due ? day.parse(due) : null },
        audit(
          c.id,
          "note",
          due ? "Follow-up scheduled for " + due : "Cleared follow-up",
        ),
      );
    });
  }
  async function snapshot(store: Store): Promise<Data> {
    const [suppliers, claims] = await Promise.all([
      db.suppliers.where("storeId").equals(store.id).toArray(),
      db.claims.where("storeId").equals(store.id).reverse().sortBy("updatedAt"),
    ]);
    const ids = claims.map((c) => c.id);
    const [policies, files, events] = await Promise.all([
      db.policies
        .where("supplierId")
        .anyOf(suppliers.map((s) => s.id))
        .toArray(),
      db.evidence.where("claimId").anyOf(ids).toArray(),
      db.events.where("claimId").anyOf(ids).sortBy("at"),
    ]);
    return { store, suppliers, policies, claims, files, events };
  }
  async function clearStore(s: Store) {
    await db.transaction("rw", tables, async () => {
      const data = await snapshot(s);
      await db.events.bulkDelete(data.events.map((e) => e.id));
      await db.evidence.bulkDelete(data.files.map((f) => f.id));
      await db.claims.bulkDelete(data.claims.map((c) => c.id));
      await db.policies.bulkDelete(data.policies.map((p) => p.id));
      await db.suppliers.bulkDelete(data.suppliers.map((v) => v.id));
      await db.stores.delete(s.id);
      await db.settings
        .where("key")
        .startsWith(s.id + "/")
        .delete();
      if ((await db.settings.get("active"))?.value === s.id)
        await db.settings.delete("active");
    });
  }
  async function restore(raw: unknown) {
    const b = backup.parse(raw);
    const vendors = new Set(b.suppliers.map((s) => s.id)),
      claims = new Map(b.claims.map((c) => [c.id, c])),
      policies = new Map(b.policies.map((p) => [p.id, p]));
    if (
      b.suppliers.some((s) => s.storeId !== b.store.id) ||
      b.policies.some((p) => !vendors.has(p.supplierId)) ||
      b.claims.some(
        (c) =>
          c.storeId !== b.store.id ||
          c.isDemo !== b.store.isDemo ||
          !vendors.has(c.supplierId) ||
          (c.policyVersionId &&
            policies.get(c.policyVersionId)?.supplierId !== c.supplierId),
      ) ||
      [...b.events, ...b.manifest].some((e) => !claims.has(e.claimId))
    )
      throw Error("Backup contains inconsistent workspace references.");
    for (const c of b.claims) {
      const history = b.events.filter((e) => e.claimId === c.id),
        settled = history.filter((e) =>
          ["credit_received", "replacement_received"].includes(e.kind),
        );
      if (
        settled.length !== (c.status === "resolved" ? 1 : 0) ||
        settled.some((e) =>
          e.kind === "credit_received"
            ? e.currency !== c.currency || !e.amountMinor
            : !e.quantity,
        ) ||
        (c.status === "resolved" && !history.some((e) => e.kind === "approved"))
      )
        throw Error("Backup contains inconsistent settlement history.");
    }
    await db.transaction("rw", tables, async () => {
      if (await db.stores.get(b.store.id))
        throw Error(
          "This workspace already exists. Import requires an unused workspace ID.",
        );
      await db.stores.add(b.store);
      await db.suppliers.bulkAdd(b.suppliers);
      await db.policies.bulkAdd(b.policies);
      await db.claims.bulkAdd(b.claims);
      await db.events.bulkAdd(b.events);
      await selectStore(b.store.id);
    });
  }

  async function appendEvent(event: Audit) {
    await db.events.add(eventSchema.parse(event));
  }

  return {
    selectStore,
    createStore,
    saveSupplier,
    deleteSupplier,
    savePolicy,
    createClaim,
    editClaim,
    adoptPolicy,
    addEvidence,
    updateEvidence,
    transition,
    schedule,
    snapshot,
    clearStore,
    restore,
    appendEvent,
  };
}
export const localOperations = workspaceOperations(db);
export const {
  selectStore,
  createStore,
  saveSupplier,
  deleteSupplier,
  savePolicy,
  createClaim,
  editClaim,
  adoptPolicy,
  addEvidence,
  updateEvidence,
  transition,
  schedule,
  snapshot,
  clearStore,
  restore,
  appendEvent,
} = localOperations;
export const tables = [
  db.stores,
  db.suppliers,
  db.policies,
  db.claims,
  db.evidence,
  db.events,
  db.settings,
];
