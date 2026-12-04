import { describe, expect, it } from "vitest";
import { demoData } from "../../src/data/demo";
import { analytics, checkTransition, readiness } from "../../src/domain/rules";
import { formatMoney, toMinor, type Evidence } from "../../src/domain/model";
import { validateFile } from "../../src/data/db";
import { packetSections, letter } from "../../src/services/packet";
const d = demoData(),
  c = d.claims[0],
  p = d.policies[0];
function file(category: Evidence["category"], verifiedByUser = true): Evidence {
  return {
    id: category,
    category,
    claimId: c.id,
    fileName: "example",
    mimeType: category === "defect_photo" ? "image/png" : "application/pdf",
    sizeBytes: 4,
    content: new Blob(["demo"]),
    uploadedAt: c.createdAt,
    verifiedByUser,
  };
}
const files = [file("supplier_invoice"), file("defect_photo")];
describe("approved rule snapshots", () => {
  it("requires approval and matching supplier and version", () => {
    for (const policy of [
      undefined,
      { ...p, approved: false },
      { ...p, id: "v2" },
      { ...p, supplierId: "other" },
    ])
      expect(readiness(c, policy, files).state).toBe("not_configured");
  });
  it("requires a verified invoice plus a confirmed reference", () => {
    expect(
      readiness(c, p, []).items.find((i) => i.key === "supplier_invoice")?.ok,
    ).toBe(false);
    expect(readiness({ ...c, supplierInvoiceNumber: "" }, p, files).state).toBe(
      "needs_evidence",
    );
  });
  it("counts a photo only when verified, reversible after removal", () => {
    expect(readiness(c, p, [files[0], file("defect_photo", false)]).state).toBe(
      "needs_evidence",
    );
    expect(readiness(c, p, files).state).toBe("documentation_ready");
    expect(readiness(c, p, [files[0]]).state).toBe("needs_evidence");
  });
  it("checks custom rules and confirmed fields", () => {
    const r = readiness(
      { ...c, serialNumber: "", confirmedIssueSummary: "" },
      {
        ...p,
        customRequirement: "Inspection slip",
        requiredEvidence: ["serial_number", "defect_description", "other"],
      },
      files,
    );
    expect(r.items.filter((i) => !i.ok).map((i) => i.label)).toEqual([
      "Serial number",
      "Confirmed defect description",
      "Inspection slip",
    ]);
  });
  it.each([
    ["2024-02-28", "2024-02-28", "within"],
    ["2024-02-28", "2024-02-29", "within"],
    ["2024-02-28", "2024-03-01", "possibly_outside"],
    ["2024-02-28", "2024-02-27", "possibly_outside"],
    [null, "2024-02-28", "unknown"],
    ["2024-02-28", null, "unknown"],
  ])("dates %s to %s → %s", (from, to, state) => {
    expect(
      readiness(
        { ...c, supplierPurchaseDate: from, customerReturnDate: to },
        { ...p, reportingWindowDays: 1 },
        files,
      ).windowStatus,
    ).toBe(state);
  });
  it("uses delivery basis only when known", () =>
    expect(
      readiness(c, { ...p, reportingWindowAnchor: "supplier_delivery" }, files)
        .state,
    ).toBe("needs_review"));
});
describe("financial truth and packets", () => {
  it("parses minor units without floating point accumulation", () => {
    expect(toMinor("0.09")).toBe(9);
    expect(toMinor("")).toBe(null);
    expect(() => toMinor("4.555")).toThrow();
    expect(formatMoney(null, "USD")).toBe("—");
    expect(formatMoney(95000, "INR")).toContain("950");
  });
  it("deduplicates fulfillment, excludes rejected and separates currencies", () => {
    const cases = [...d.claims, { ...c, id: "usd", currency: "USD" as const }];
    const a = analytics(cases, [...d.events, ...d.events]);
    expect(a.received).toEqual({ INR: 60000 });
    expect(a.potential.USD).toBe(95000);
    expect(a.potential.INR).toBe(595000);
    expect(a.open.length).toBe(7);
  });
  it("packet reflects actual evidence, submission history and sample fixture", () => {
    const body = letter(c, d.suppliers[0]),
      draft = packetSections({ ...d, files: [files[0]] }, c, body);
    expect(draft.title).toContain("not submitted");
    expect(draft.sections.flat(2).join(" ")).toContain("Missing: Defect photo");
    expect(packetSections(d, d.claims[1], "Draft").title).toContain(
      "External submission recorded",
    );
  });
  it("rejects bypasses, incomplete ready, missing channel or fulfillment", () => {
    const event = { date: "2026-11-20", notes: "clerk record" };
    expect(() =>
      checkTransition(
        c,
        { ...event, to: "resolved" },
        "documentation_ready",
        [],
      ),
    ).toThrow();
    expect(() =>
      checkTransition(c, { ...event, to: "ready" }, "needs_evidence", []),
    ).toThrow();
    expect(() =>
      checkTransition(
        { ...c, status: "ready" },
        { ...event, to: "submitted" },
        "documentation_ready",
        [],
      ),
    ).toThrow();
    expect(() =>
      checkTransition(
        { ...c, status: "approved_pending_fulfillment" },
        { ...event, to: "resolved" },
        "documentation_ready",
        [],
      ),
    ).toThrow();
  });
});
describe("local evidence validation", () => {
  it.each([
    new Blob([], { type: "image/png" }),
    new Blob(["wrong header"], { type: "image/png" }),
    new Blob(["%PDF-1.4"], { type: "image/jpeg" }),
    new Blob([new Uint8Array(10485761)], { type: "image/png" }),
  ])("rejects invalid files", async (file) => {
    await expect(validateFile(file, "other")).rejects.toThrow();
  });
  it("rejects PDF classified as defect photo", async () => {
    await expect(
      validateFile(
        new Blob(["%PDF-example"], { type: "application/pdf" }),
        "defect_photo",
      ),
    ).rejects.toThrow();
  });
});
