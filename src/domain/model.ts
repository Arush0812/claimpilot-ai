import { z } from "zod";

export const states = [
  "draft",
  "needs_evidence",
  "ready",
  "submitted",
  "awaiting_supplier",
  "needs_more_info",
  "approved_pending_fulfillment",
  "resolved",
  "rejected",
  "withdrawn",
] as const;
export const requirements = [
  "supplier_invoice",
  "serial_number",
  "defect_description",
  "defect_photo",
  "other",
] as const;
export const categories = [
  "supplier_invoice",
  "defect_photo",
  "customer_receipt",
  "other",
] as const;
export const anchors = [
  "supplier_purchase",
  "supplier_delivery",
  "customer_sale",
] as const;
export const stateNames: Record<Status, string> = {
  draft: "Draft",
  needs_evidence: "Needs evidence",
  ready: "Ready to prepare",
  submitted: "Submitted",
  awaiting_supplier: "Awaiting supplier",
  needs_more_info: "More info requested",
  approved_pending_fulfillment: "Approved · pending fulfillment",
  resolved: "Resolved",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};
export const labels: Record<string, string> = {
  supplier_invoice: "Supplier invoice",
  serial_number: "Serial number",
  defect_description: "Confirmed defect description",
  defect_photo: "Defect photo",
  other: "Custom requirement",
  customer_receipt: "Customer receipt",
  supplier_purchase: "Supplier purchase",
  supplier_delivery: "Supplier delivery",
  customer_sale: "Customer sale",
  documentation_ready: "Documentation ready for review",
  needs_review: "Needs manual review",
  needs_evidence: "Needs evidence",
  not_configured: "Approved policy needed",
  within: "Within recorded window",
  possibly_outside: "Possibly outside window",
  unknown: "Window unknown",
  not_applicable: "No window specified",
};
export const id = z.string().trim().min(1).max(100);
const name = z.string().trim().min(1).max(160);
const small = z.string().trim().max(200).default("");
export const day = z.iso.date();
export const instant = z.iso.datetime();
export const currency = z.enum(["INR", "USD", "EUR", "GBP"]);
export const money = z.number().int().min(0).max(999999999999);
export const storeSchema = z.object({
  id,
  name,
  currency,
  isDemo: z.boolean(),
  createdAt: instant,
});
export const supplierSchema = z.object({
  id,
  storeId: id,
  name,
  contactEmail: z.union([z.email(), z.literal("")]).default(""),
  notes: z.string().max(2200).default(""),
  createdAt: instant,
});
export const policySchema = z
  .object({
    id,
    supplierId: id,
    versionLabel: name,
    sourceName: small,
    sourceText: z.string().max(12000),
    requiredEvidence: z.array(z.enum(requirements)).max(5),
    reportingWindowDays: z.number().int().min(0).max(36500).nullable(),
    reportingWindowAnchor: z.enum(anchors),
    customRequirement: small,
    approved: z.boolean(),
    approvedAt: instant.nullable(),
    createdAt: instant,
    effectiveDate: day.nullable().default(null),
  })
  .refine(
    (p) => !p.requiredEvidence.includes("other") || !!p.customRequirement,
    "Describe the custom requirement.",
  )
  .refine(
    (p) => p.approved === Boolean(p.approvedAt),
    "Approval date and approval must agree.",
  );
export const fieldsSchema = z.object({
  supplierId: id,
  productName: name,
  modelNumber: small,
  sku: small,
  serialNumber: small,
  rawIssueNote: z
    .string()
    .trim()
    .min(10, "Enter at least 10 characters in the issue note.")
    .max(2500),
  confirmedIssueSummary: z.string().trim().max(1000).default(""),
  issueCategory: small,
  supplierInvoiceNumber: small,
  supplierPurchaseDate: day.nullable().default(null),
  supplierDeliveryDate: day.nullable().default(null),
  customerSaleDate: day.nullable().default(null),
  customerReturnDate: day.nullable().default(null),
  customerResolution: z
    .enum(["unknown", "replaced", "refunded", "repaired", "none", "other"])
    .default("unknown"),
  currency,
  supplierCostMinor: money.nullable().default(null),
  useCostEstimate: z.boolean().default(false),
  customConfirmed: z.boolean().default(false),
  requestedOutcome: z
    .enum(["review", "credit", "replacement", "repair", "other"])
    .default("review"),
});
export const claimSchema = fieldsSchema.extend({
  id,
  storeId: id,
  caseNumber: name,
  policyVersionId: id.nullable(),
  status: z.enum(states),
  packetBody: z.string().max(3600).nullable(),
  followUpDueDate: day.nullable(),
  createdAt: instant,
  updatedAt: instant,
  isDemo: z.boolean(),
  revision: z.number().int().nonnegative().default(0),
});
export const eventSchema = z.object({
  id,
  claimId: id,
  kind: z.enum([
    "created",
    "edited",
    "evidence_added",
    "evidence_removed",
    "evidence_verified",
    "packet_exported",
    "externally_submitted",
    "supplier_responded",
    "approved",
    "rejected",
    "credit_received",
    "replacement_received",
    "withdrawn",
    "note",
    "ai_proposed",
    "ai_applied",
  ]),
  at: instant,
  date: day,
  notes: z.string().max(2400),
  reference: small,
  channel: small,
  amountMinor: money.nullable(),
  currency: currency.nullable(),
  quantity: z.number().int().min(1).max(99999).nullable(),
});
export const fileSchema = z.object({
  id,
  claimId: id,
  category: z.enum(categories),
  fileName: name,
  mimeType: z.enum(["application/pdf", "image/png", "image/jpeg"]),
  sizeBytes: z.number().int().positive().max(10485760),
  uploadedAt: instant,
  verifiedByUser: z.boolean(),
});
export type Status = (typeof states)[number];
export type Requirement = (typeof requirements)[number];
export type Store = z.infer<typeof storeSchema>;
export type Supplier = z.infer<typeof supplierSchema>;
export type Policy = z.infer<typeof policySchema>;
export type Fields = z.infer<typeof fieldsSchema>;
export type Claim = z.infer<typeof claimSchema>;
export type Audit = z.infer<typeof eventSchema>;
export type FileMeta = z.infer<typeof fileSchema>;
export type Evidence = FileMeta & { content?: Blob; storedInAccount?: true };
export const isoNow = () => new Date().toISOString();
export function localDay(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export const newId = () => crypto.randomUUID();
export function displayDate(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(value))
    : "Not provided";
}
export function formatMoney(value: number | null, code: string) {
  return value === null
    ? "—"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: code,
        minimumFractionDigits: value % 100 ? 2 : 0,
        maximumFractionDigits: 2,
      }).format(value / 100);
}
export function toMinor(value: string) {
  if (!value.trim()) return null;
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(value.trim()))
    throw Error("Enter a non-negative amount with up to two decimal places.");
  const [units, fraction = ""] = value.trim().split(".");
  return money.parse(Number(units) * 100 + Number(fraction.padEnd(2, "0")));
}
export function messageOf(e: unknown) {
  if (e instanceof z.ZodError)
    return e.issues
      .map((i) => i.path.join(" ") + " " + i.message)
      .slice(0, 3)
      .join(". ");
  if (e instanceof Error) {
    if (/quota/i.test(e.name))
      return "Browser storage is full. Free space or remove an attachment and try again.";
    return e.message;
  }
  return "The operation could not be completed. Try again.";
}
