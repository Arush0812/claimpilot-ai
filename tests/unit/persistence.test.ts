import "fake-indexeddb/auto";
import Dexie from "dexie";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addEvidence,
  adoptPolicy,
  backupData,
  clearStore,
  createClaim,
  createStore,
  db,
  deleteSupplier,
  editClaim,
  restore,
  savePolicy,
  saveSupplier,
  snapshot,
  transition,
  updateEvidence,
  WorkspaceDB,
} from "../../src/data/db";
import { demoData } from "../../src/data/demo";
import { analytics } from "../../src/domain/rules";
import { type Claim } from "../../src/domain/model";
const seed = demoData(),
  s = seed.store,
  p = seed.policies[0],
  c = seed.claims[0];
beforeEach(async () => {
  await db.delete();
  await db.open();
  await db.stores.add(s);
  await saveSupplier(seed.suppliers[0]);
  await savePolicy(p);
});
async function current(id: string) {
  return (await db.claims.get(id))!;
}
describe("transactional persistence", () => {
  it("opens parallel drafts with unique numbers and preserves them on reopen", async () => {
    const drafts = await Promise.all([createClaim(s, c), createClaim(s, c)]);
    expect(new Set(drafts.map((x) => x.caseNumber)).size).toBe(2);
    db.close();
    await db.open();
    expect((await snapshot(s)).claims).toHaveLength(2);
  });
  it("pins immutable policies, rejects stale edits and guards supplier deletion", async () => {
    const draft = await createClaim(s, c);
    await expect(savePolicy(p)).rejects.toThrow();
    await savePolicy({ ...p, id: "v2", createdAt: new Date().toISOString() });
    expect((await current(draft.id)).policyVersionId).toBe(p.id);
    await adoptPolicy(draft, { ...p, id: "v2" });
    await expect(
      editClaim(draft, { serialNumber: "lost update" }),
    ).rejects.toThrow(/changed/);
    await expect(deleteSupplier(seed.suppliers[0])).rejects.toThrow(
      /reference/,
    );
  });
  it("stores verified binary and rolls back a duplicate settlement", async () => {
    let claim = await createClaim(s, c);
    for (const [category, file] of [
      [
        "supplier_invoice",
        new File(["%PDF-content"], "receipt.pdf", { type: "application/pdf" }),
      ],
      [
        "defect_photo",
        new File(
          [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0])],
          "return.png",
          { type: "image/png" },
        ),
      ],
    ] as const) {
      await addEvidence(claim, file, category);
      claim = await current(claim.id);
      const f = await db.evidence
        .where("claimId")
        .equals(claim.id)
        .filter((e) => e.category === category)
        .first();
      await updateEvidence(claim, f!, false);
      claim = await current(claim.id);
    }
    for (const to of [
      "ready",
      "submitted",
      "approved_pending_fulfillment",
    ] as Claim["status"][]) {
      await transition(claim, {
        to,
        date: "2026-11-20",
        channel: "supplier portal",
        notes: "Retailer confirmed",
      });
      claim = await current(claim.id);
    }
    expect(analytics([claim], await db.events.toArray()).received).toEqual({});
    const payment = {
      to: "resolved" as const,
      date: "2026-11-21",
      fulfillment: "credit_received" as const,
      amountMinor: 95000,
      notes: "Credit received",
    };
    const runs = await Promise.allSettled([
      transition(claim, payment),
      transition(claim, payment),
    ]);
    expect(runs.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const d = await snapshot(s);
    expect(analytics(d.claims, d.events).received).toEqual({ INR: 95000 });
  });
  it("restores valid metadata atomically and rejects broken graphs and duplicates", async () => {
    await createClaim(s, c);
    const b = backupData(await snapshot(s));
    await expect(restore(b)).rejects.toThrow(/exists/);
    await clearStore(s);
    await expect(restore({ ...b, suppliers: [] })).rejects.toThrow();
    expect(await db.stores.count()).toBe(0);
    await restore(b);
    expect((await snapshot(s)).claims).toHaveLength(1);
    await expect(restore({ ...b, schemaVersion: 3 })).rejects.toThrow();
  });
  it("isolates workspaces and their cleanup", async () => {
    const own = await createStore("Independent", "GBP");
    await expect(createClaim(own, c)).rejects.toThrow(/supplier/);
    await clearStore(s);
    expect(await db.stores.get(own.id)).toBeTruthy();
  });
  it("upgrades v1 records without dropping content", async () => {
    const name = "claimpilot-migration-test";
    const v1 = new Dexie(name);
    v1.version(1).stores({
      claims:
        "id,storeId,supplierId,[storeId+caseNumber],status,followUpDueDate",
    });
    await v1.table("claims").add({ ...c, revision: undefined });
    v1.close();
    const next = new WorkspaceDB(name);
    await next.open();
    expect(await next.claims.get(c.id)).toMatchObject({
      revision: 0,
      serialNumber: c.serialNumber,
    });
    await next.delete();
  });
});
