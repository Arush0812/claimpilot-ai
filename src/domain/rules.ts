import {
  day,
  labels,
  localDay,
  stateNames,
  type Audit,
  type Claim,
  type Evidence,
  type Policy,
  type Requirement,
  type Status,
} from "./model";
export const closed = (s: Status) =>
  ["resolved", "rejected", "withdrawn"].includes(s);
const next: Record<Status, Status[]> = {
  draft: ["needs_evidence", "ready", "withdrawn"],
  needs_evidence: ["draft", "ready", "withdrawn"],
  ready: ["needs_evidence", "submitted", "withdrawn"],
  submitted: [
    "awaiting_supplier",
    "needs_more_info",
    "approved_pending_fulfillment",
    "rejected",
    "withdrawn",
  ],
  awaiting_supplier: [
    "needs_more_info",
    "approved_pending_fulfillment",
    "rejected",
    "withdrawn",
  ],
  needs_more_info: [
    "awaiting_supplier",
    "approved_pending_fulfillment",
    "rejected",
    "withdrawn",
  ],
  approved_pending_fulfillment: ["resolved", "needs_more_info", "rejected"],
  resolved: [],
  rejected: [],
  withdrawn: [],
};
export const nextStates = (s: Status) => next[s];
export function readiness(c: Claim, p: Policy | undefined, files: Evidence[]) {
  const validPolicy =
    p?.approved && p.id === c.policyVersionId && p.supplierId === c.supplierId;
  const verified = (category: string) =>
    files.some(
      (f) =>
        f.claimId === c.id &&
        f.verifiedByUser &&
        f.category === category &&
        (f.storedInAccount === true || (f.content?.size ?? 0) > 0) &&
        (category !== "defect_photo" || f.mimeType.startsWith("image/")),
    );
  const checks: Record<Requirement, boolean> = {
    supplier_invoice: !!c.supplierInvoiceNumber && verified("supplier_invoice"),
    defect_photo: verified("defect_photo"),
    serial_number: !!c.serialNumber,
    defect_description: !!c.confirmedIssueSummary,
    other: c.customConfirmed,
  };
  const hints: Record<Requirement, string> = {
    supplier_invoice:
      "Enter the supplier invoice reference and verify its attached file.",
    defect_photo: "Attach a JPEG or PNG and verify the photo.",
    serial_number: "Confirm the product serial number.",
    defect_description: "Review the note and enter a confirmed description.",
    other: p?.customRequirement || "Confirm the custom requirement.",
  };
  const items = (validPolicy ? p.requiredEvidence : []).map((key) => ({
    key,
    label: key === "other" ? p?.customRequirement || labels.other : labels[key],
    ok: checks[key],
    hint: hints[key],
  }));
  let windowStatus = "not_applicable";
  const warnings: string[] = [];
  if (validPolicy && p.reportingWindowDays !== null) {
    const anchor = {
      supplier_purchase: c.supplierPurchaseDate,
      supplier_delivery: c.supplierDeliveryDate,
      customer_sale: c.customerSaleDate,
    }[p.reportingWindowAnchor];
    const diff =
      anchor && c.customerReturnDate
        ? (Date.parse(c.customerReturnDate) - Date.parse(anchor)) / 86400000
        : null;
    windowStatus =
      diff === null
        ? "unknown"
        : diff < 0 || diff > p.reportingWindowDays
          ? "possibly_outside"
          : "within";
    if (windowStatus !== "within")
      warnings.push(
        labels[windowStatus] +
          ". Check the anchor and reported return date with the supplier.",
      );
  }
  if (
    c.customerSaleDate &&
    c.customerReturnDate &&
    c.customerReturnDate < c.customerSaleDate
  )
    warnings.push("Return predates the customer sale.");
  if (
    [
      c.customerReturnDate,
      c.customerSaleDate,
      c.supplierPurchaseDate,
      c.supplierDeliveryDate,
    ].some((d) => d && d > localDay())
  )
    warnings.push("A recorded date is in the future.");
  if (
    validPolicy &&
    p.effectiveDate &&
    c.supplierPurchaseDate &&
    c.supplierPurchaseDate < p.effectiveDate
  )
    warnings.push("Purchase predates the recorded policy effective date.");
  const state = !validPolicy
    ? "not_configured"
    : items.some((i) => !i.ok)
      ? "needs_evidence"
      : warnings.length
        ? "needs_review"
        : "documentation_ready";
  return {
    state,
    items,
    warnings,
    windowStatus,
    complete: items.filter((i) => i.ok).length,
  };
}
export interface Transition {
  to: Status;
  date: string;
  notes: string;
  channel?: string;
  reference?: string;
  followUp?: string | null;
  fulfillment?: "credit_received" | "replacement_received";
  amountMinor?: number | null;
  quantity?: number | null;
}
export function checkTransition(
  c: Claim,
  t: Transition,
  ready: string,
  events: Audit[],
) {
  if (!next[c.status].includes(t.to))
    throw Error("This workflow change is unavailable. Refresh the case.");
  if (!day.safeParse(t.date).success || t.date > localDay())
    throw Error("Enter a valid event date through today.");
  if (["submitted", "ready"].includes(t.to) && ready !== "documentation_ready")
    throw Error(
      "Complete the approved policy checklist and date review first.",
    );
  if (t.to === "submitted" && !t.channel?.trim())
    throw Error("Record the external submission channel.");
  const submission = events.find(
    (e) => e.claimId === c.id && e.kind === "externally_submitted",
  );
  if (
    [
      "submitted",
      "awaiting_supplier",
      "needs_more_info",
      "approved_pending_fulfillment",
    ].includes(c.status) &&
    !submission
  )
    throw Error("External submission record is missing.");
  if (submission && t.date < submission.date)
    throw Error("The response predates external submission.");
  if (
    t.to === "submitted" &&
    c.customerReturnDate &&
    t.date < c.customerReturnDate
  )
    throw Error("Submission predates the return.");
  if (t.followUp && (!day.safeParse(t.followUp).success || t.followUp < t.date))
    throw Error("Follow-up must be on or after the event.");
  if (
    [
      "rejected",
      "withdrawn",
      "needs_more_info",
      "approved_pending_fulfillment",
    ].includes(t.to) &&
    !t.notes.trim()
  )
    throw Error("Record a reason or supplier confirmation.");
  if (t.to === "resolved") {
    const approval = events
      .slice()
      .reverse()
      .find((e) => e.claimId === c.id && e.kind === "approved");
    if (!approval || t.date < approval.date)
      throw Error("Record supplier approval before fulfillment.");
    if (
      t.fulfillment === "credit_received" &&
      Number.isSafeInteger(t.amountMinor) &&
      Number(t.amountMinor) > 0
    )
      return;
    if (
      t.fulfillment === "replacement_received" &&
      Number.isInteger(t.quantity) &&
      Number(t.quantity) > 0
    )
      return;
    throw Error(
      "Record a positive credit received or the number of replacements received.",
    );
  }
}
export function analytics(cases: Claim[], events: Audit[]) {
  const open = cases.filter((c) => !closed(c.status));
  const ids = new Map(cases.map((c) => [c.id, c]));
  const received: Record<string, number> = {},
    potential: Record<string, number> = {};
  for (const c of open)
    if (c.useCostEstimate && c.supplierCostMinor !== null)
      potential[c.currency] =
        (potential[c.currency] || 0) + c.supplierCostMinor;
  const fulfilled = new Set<string>(),
    submitted = new Set<string>(),
    approved = new Set<string>();
  let replacements = 0;
  for (const e of events) {
    const c = ids.get(e.claimId);
    if (!c) continue;
    if (e.kind === "externally_submitted") submitted.add(c.id);
    if (e.kind === "approved") approved.add(c.id);
    if (c.status !== "resolved" || fulfilled.has(c.id)) continue;
    if (
      e.kind === "credit_received" &&
      e.amountMinor !== null &&
      e.currency === c.currency
    ) {
      received[c.currency] = (received[c.currency] || 0) + e.amountMinor;
      fulfilled.add(c.id);
    }
    if (e.kind === "replacement_received" && e.quantity) {
      replacements += e.quantity;
      fulfilled.add(c.id);
    }
  }
  return {
    open,
    received,
    potential,
    replacements,
    submitted: submitted.size,
    approved: approved.size,
    unknown: open.filter(
      (c) => !c.useCostEstimate || c.supplierCostMinor === null,
    ).length,
    followups: open.filter(
      (c) => c.followUpDueDate && c.followUpDueDate <= localDay(),
    ),
    distribution: Object.entries(stateNames)
      .map(([state, name]) => ({
        state,
        name,
        count: cases.filter((c) => c.status === state).length,
      }))
      .filter((x) => x.count),
  };
}
