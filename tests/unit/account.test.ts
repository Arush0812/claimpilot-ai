import "fake-indexeddb/auto";
import { expect, it, vi } from "vitest";
import type { AccountRow } from "../../src/data/account";

const backend = vi.hoisted(() => ({
  owner: "86c44afe-8939-47ed-8e75-80f30ce917fa",
  rows: new Map<string, AccountRow>(),
  files: new Map<string, Blob>(),
  failUpload: false,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: (
    _url: string,
    _key: string,
    options: { accessToken?: () => Promise<string> },
  ) => {
    if (!options.accessToken) {
      return {
        auth: {
          getSession: async () => ({
            data: {
              session: {
                user: { id: backend.owner },
                access_token: "test-session",
              },
            },
          }),
        },
      };
    }
    return {
      from: (table: string) => {
        const query = {
          select: () => query,
          eq: () => query,
          order: async () => {
            await options.accessToken!();
            return {
              data: [...backend.rows.values()].filter(
                (row) => row.owner_id === backend.owner,
              ),
            };
          },
          then: (resolve: (value: object) => void) =>
            resolve({ data: table === "account_evidence_slots" ? [] : null }),
        };
        return query;
      },
      storage: {
        from: () => ({
          upload: async (name: string, bytes: Blob) => {
            await options.accessToken!();
            if (backend.failUpload)
              return { error: { message: "Network interrupted" } };
            backend.files.set(name, bytes);
            return { error: null };
          },
          download: async (name: string) => {
            await options.accessToken!();
            const data = backend.files.get(name);
            return data
              ? { data, error: null }
              : { data: null, error: { message: "File absent" } };
          },
          remove: async (names: string[]) => {
            await options.accessToken!();
            for (const name of names) backend.files.delete(name);
            return { error: null };
          },
        }),
      },
      async rpc(name: string, args: Record<string, unknown>) {
        await options.accessToken!();
        const key = backend.owner + "/" + args.p_id;
        const current = backend.rows.get(key);
        if (name === "claimpilot_create_workspace") {
          if (current?.importing && args.p_importing) return { data: current };
          const row = {
            owner_id: backend.owner,
            workspace_id: args.p_id,
            revision: 0,
            importing: args.p_importing,
            snapshot: args.p_snapshot,
          } as AccountRow;
          backend.rows.set(key, structuredClone(row));
          return { data: row };
        }
        if (name === "claimpilot_save_workspace") {
          if (!current || current.revision !== args.p_expected)
            return { error: { message: "Workspace changed" } };
          const row = {
            ...current,
            snapshot: args.p_snapshot,
            importing: false,
            revision: current.revision + 1,
          } as AccountRow;
          backend.rows.set(key, structuredClone(row));
          return { data: row };
        }
        return { data: null };
      },
    };
  },
}));

it("saves an account claim and evidence across sessions, retries uploads and rejects a stale editor", async () => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://test-project.supabase.co");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  try {
    const { accountRepository, newAccountStore, accountData } =
      await import("../../src/data/account");
    const { readiness } = await import("../../src/domain/rules");
    const owner = backend.owner;
    const first = accountRepository(owner);
    const store = newAccountStore("Account shop", "INR");
    let row = await first.create(store);
    const updated = (next: AccountRow) => {
      row = next;
    };
    const supplierId = "test-vendor";
    const claim = await first.access(row, updated).write(async (ops) => {
      const at = new Date().toISOString();
      await ops.saveSupplier({
        id: supplierId,
        storeId: store.id,
        name: "Demo Parts",
        contactEmail: "",
        notes: "",
        createdAt: at,
      });
      await ops.savePolicy({
        id: "test-policy",
        supplierId,
        versionLabel: "Proof of purchase",
        sourceName: "",
        sourceText: "Supply an invoice and a defect photo.",
        requiredEvidence: ["supplier_invoice", "defect_photo"],
        reportingWindowDays: null,
        reportingWindowAnchor: "supplier_purchase",
        customRequirement: "",
        approved: true,
        approvedAt: at,
        createdAt: at,
        effectiveDate: null,
      });
      return ops.createClaim(store, {
        supplierId,
        productName: "Test keyboard",
        rawIssueNote: "Several keys stopped responding.",
        currency: "INR",
        supplierInvoiceNumber: "INV-1",
      } as Parameters<typeof ops.createClaim>[1]);
    });
    const invoice = new File(["%PDF-this is a sample invoice"], "invoice.pdf", {
      type: "application/pdf",
    });
    backend.failUpload = true;
    await expect(
      first
        .access(row, updated)
        .write((ops) =>
          ops.addEvidence(claim, invoice, "supplier_invoice", "test-invoice"),
        ),
    ).rejects.toThrow("Network interrupted");
    expect(row.snapshot.files).toHaveLength(0);
    backend.failUpload = false;
    await first
      .access(row, updated)
      .write((ops) =>
        ops.addEvidence(claim, invoice, "supplier_invoice", "test-invoice"),
      );
    const photo = new File(
      [new Uint8Array([255, 216, 255, 1, 2, 3])],
      "defect.jpg",
      { type: "image/jpeg" },
    );
    await first
      .access(row, updated)
      .write((ops) =>
        ops.addEvidence(
          row.snapshot.claims[0],
          photo,
          "defect_photo",
          "test-photo",
        ),
      );
    const second = accountRepository(owner);
    let secondRow = (await second.rows())[0];
    const received = accountData(secondRow);
    expect(received.files.map((file) => file.fileName).sort()).toEqual([
      "defect.jpg",
      "invoice.pdf",
    ]);
    const updateSecond = (next: AccountRow) => {
      secondRow = next;
    };
    for (const file of received.files) {
      const access = second.access(secondRow, updateSecond);
      expect((await access.openEvidence(file)).size).toBe(file.sizeBytes);
      await access.write((ops) =>
        ops.updateEvidence(secondRow.snapshot.claims[0], file, false),
      );
    }
    const verified = accountData(secondRow);
    expect(
      readiness(verified.claims[0], verified.policies[0], verified.files).state,
    ).toBe("documentation_ready");
    await second
      .access(secondRow, updateSecond)
      .write((ops) =>
        ops.editClaim(secondRow.snapshot.claims[0], {
          productName: "Renamed on device B",
        }),
      );
    await expect(
      first
        .access(row, updated)
        .write((ops) =>
          ops.editClaim(row.snapshot.claims[0], { productName: "Stale name" }),
        ),
    ).rejects.toThrow("Workspace changed");
    expect((await first.rows())[0].snapshot.claims[0].productName).toBe(
      "Renamed on device B",
    );
    backend.owner = "19deae3d-c813-4fa4-8739-06ddb4e306b4";
    expect(await accountRepository(backend.owner).rows()).toEqual([]);
    await expect(
      first.access(row, updated).openEvidence(received.files[0]),
    ).rejects.toThrow(/account changed/i);
  } finally {
    vi.unstubAllEnvs();
  }
});
