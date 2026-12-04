import fixture from "../../fixtures/demo_data.json";
import invoiceUrl from "../../fixtures/demo_invoice.pdf?url";
import { audit, db, selectStore, tables, type Data } from "./db";
import {
  claimSchema,
  fileSchema,
  policySchema,
  storeSchema,
  supplierSchema,
  type Audit,
} from "../domain/model";
export { default as samplePhoto } from "../../fixtures/demo_defect_photo.png?url";
export const sampleTime = "2026-11-24T10:00:00.000Z";
export function demoData(): Data {
  const createdAt = "2026-11-01T10:00:00.000Z";
  const store = storeSchema.parse({ ...fixture.store, createdAt }),
    suppliers = fixture.suppliers.map((s) =>
      supplierSchema.parse({ ...s, storeId: store.id, createdAt }),
    ),
    policies = fixture.policies.map((p) =>
      policySchema.parse({ ...p, createdAt: p.approvedAt }),
    );
  const events: Audit[] = [];
  const claims = fixture.cases.map((v) => {
    const opened = v.customerReturnDate + "T10:00:00.000Z";
    const push = (
      kind: Audit["kind"],
      notes: string,
      date: string,
      extra: Partial<Audit> = {},
    ) =>
      events.push(
        audit(v.id, kind, notes, {
          date,
          at: date + "T12:00:00.000Z",
          ...extra,
        }),
      );
    push("created", "Fictional case opened", v.customerReturnDate);
    const sub = v.externalSubmission;
    if (sub)
      push(
        "externally_submitted",
        "Sample external submission recorded",
        sub.date,
        { reference: sub.reference, channel: sub.channel },
      );
    if (v.settlement || v.supplierResponse)
      push(
        "externally_submitted",
        "Synthetic external submission for sample history",
        v.customerReturnDate,
        { channel: "Sample supplier portal" },
      );
    if (v.settlement) {
      push(
        "approved",
        "Fictional supplier approved store credit",
        v.settlement.date,
      );
      push(
        "credit_received",
        "Sample credit note recorded",
        v.settlement.date,
        {
          amountMinor: v.settlement.amountMinor,
          currency: "INR",
          reference: v.settlement.reference,
        },
      );
    }
    if (v.supplierResponse)
      push("rejected", v.supplierResponse.note, v.supplierResponse.date);
    return claimSchema.parse({
      ...v,
      storeId: store.id,
      serialNumber: v.serialNumber ?? "",
      confirmedIssueSummary: v.confirmedIssueSummary ?? "",
      supplierInvoiceNumber: v.supplierInvoiceNumber ?? "",
      useCostEstimate: true,
      packetBody: null,
      followUpDueDate: sub ? "2026-11-25" : null,
      createdAt: opened,
      updatedAt: v.id === "case-1042" ? sampleTime : opened,
    });
  });
  return { store, suppliers, policies, claims, files: [], events };
}
export async function enterDemo() {
  const d = demoData();
  if (await db.stores.get(d.store.id)) {
    await selectStore(d.store.id);
    return;
  }
  const response = await fetch(invoiceUrl);
  if (!response.ok)
    throw Error("Cannot load the sample invoice. Reload and retry.");
  const content = new Blob([await response.arrayBuffer()], {
    type: "application/pdf",
  });
  if (!((await content.slice(0, 5).text()) === "%PDF-"))
    throw Error("Sample invoice could not be verified.");
  const f = fileSchema.parse({
    id: "demo-evidence-invoice",
    claimId: "case-1042",
    category: "supplier_invoice",
    fileName: "demo_invoice.pdf",
    mimeType: "application/pdf",
    sizeBytes: content.size,
    uploadedAt: sampleTime,
    verifiedByUser: true,
  });
  await db.transaction("rw", tables, async () => {
    if (!(await db.stores.get(d.store.id))) {
      await db.stores.add(d.store);
      await db.suppliers.bulkAdd(d.suppliers);
      await db.policies.bulkAdd(d.policies);
      await db.claims.bulkAdd(d.claims);
      await db.events.bulkAdd(d.events);
      await db.evidence.add({ ...f, content });
      await db.events.add(
        audit(
          "case-1042",
          "evidence_added",
          "Sample supplier invoice verified",
          { at: sampleTime, date: "2026-11-24" },
        ),
      );
    }
    await selectStore(d.store.id);
  });
}
