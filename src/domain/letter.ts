import type { Claim, Supplier } from "./model";
export function letter(c: Claim, s: Supplier) {
  return (
    "Dear " +
    s.name +
    ",\n\nPlease review " +
    c.productName +
    " for " +
    (c.requestedOutcome === "review"
      ? "warranty service"
      : c.requestedOutcome) +
    ". " +
    (c.confirmedIssueSummary ||
      "The defect description is pending retailer confirmation.") +
    "\n\nPlease confirm the applicable next steps and any additional evidence required."
  );
}
