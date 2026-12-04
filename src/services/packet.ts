import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import fontUrl from "@fontsource/inter/files/inter-latin-400-normal.woff?url";
import { displayDate, labels, stateNames, type Claim } from "../domain/model";
import { type Data } from "../data/db";
import { readiness } from "../domain/rules";
export { letter } from "../domain/letter";
export function packetSections(d: Data, c: Claim, body: string) {
  const supplier = d.suppliers.find((s) => s.id === c.supplierId)!,
    policy = d.policies.find((p) => p.id === c.policyVersionId),
    files = d.files.filter((f) => f.claimId === c.id),
    r = readiness(c, policy, files);
  const submission = d.events.find(
    (e) => e.claimId === c.id && e.kind === "externally_submitted",
  );
  return {
    title: submission
      ? "External submission recorded"
      : "DRAFT — not submitted",
    sections: [
      [
        "Case record",
        [
          c.caseNumber + "  /  " + c.productName,
          "Retailer: " + d.store.name,
          "Supplier: " + supplier.name,
          "Workflow: " + stateNames[c.status],
          submission
            ? "Submitted " +
              displayDate(submission.date) +
              " via " +
              submission.channel +
              " · " +
              (submission.reference || "No reference provided")
            : "Prepared for manual supplier review.",
          "Policy: " + (policy?.versionLabel || "Not provided"),
          "Documentation: " + labels[r.state],
          ...r.items.filter((i) => !i.ok).map((i) => "Missing: " + i.label),
          ...r.warnings,
        ],
      ],
      [
        "Product and transaction",
        [
          "Model: " +
            (c.modelNumber || "Not provided") +
            "  /  SKU: " +
            (c.sku || "Not provided"),
          "Serial: " + (c.serialNumber || "Not provided"),
          "Invoice: " + (c.supplierInvoiceNumber || "Not provided"),
          "Supplier purchase: " +
            displayDate(c.supplierPurchaseDate) +
            "  /  Customer return: " +
            displayDate(c.customerReturnDate),
          "Supplier unit cost: " +
            (c.supplierCostMinor === null
              ? "Not provided"
              : c.currency + " " + (c.supplierCostMinor / 100).toFixed(2)),
          "Requested outcome: " + c.requestedOutcome,
        ],
      ],
      ["Cover letter", body.split("\n")],
      [
        "Evidence manifest",
        files.length
          ? files.map(
              (f) =>
                f.fileName +
                " · " +
                (labels[f.category] || f.category) +
                " · " +
                (f.verifiedByUser ? "retailer verified" : "unverified") +
                " · " +
                Math.ceil(f.sizeBytes / 1024) +
                " KB",
            )
          : ["No attachments recorded."],
      ],
      [
        "Submission instructions",
        [
          "Supply the listed originals separately using the supplier’s process. The supplier determines eligibility and any credit.",
        ],
      ],
    ] as [string, string[]][],
  };
}
export async function makePDF(d: Data, c: Claim, body: string) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const response = await fetch(fontUrl);
  if (!response.ok) throw Error("PDF font unavailable. Reload and try again.");
  const font = await pdf.embedFont(await response.arrayBuffer(), {
    subset: true,
  });
  const packet = packetSections(d, c, body);
  const color = rgb(0.08, 0.15, 0.2),
    accent = rgb(0.03, 0.43, 0.38);
  let page = pdf.addPage([595, 842]),
    y = 0;
  function header() {
    page.drawRectangle({
      x: 0,
      y: 763,
      width: 595,
      height: 79,
      color: rgb(0.06, 0.18, 0.21),
    });
    page.drawText("ClaimPilot AI    /    SUPPLIER WARRANTY REVIEW", {
      x: 40,
      y: 804,
      size: 15,
      font,
      color: rgb(1, 1, 1),
    });
    page.drawText((d.store.isDemo ? "SAMPLE DATA   ·   " : "") + packet.title, {
      x: 40,
      y: 780,
      size: 11,
      font,
      color: rgb(0.66, 0.95, 0.84),
    });
    y = 739;
  }
  function line(text: string, size = 10, heading = false) {
    if (y < 62) {
      page = pdf.addPage([595, 842]);
      header();
    }
    page.drawText(text, {
      x: 40,
      y,
      size,
      font,
      color: heading ? accent : color,
    });
    y -= size + 5;
  }
  header();
  for (const [heading, rows] of packet.sections) {
    line(heading, 13, true);
    for (const row of rows) {
      for (const l of wrap(row, font, 10, 508)) line(l);
    }
    y -= 8;
  }
  const pages = pdf.getPages();
  pages.forEach((p, i) =>
    p.drawText(
      c.caseNumber +
        "   ·   " +
        new Date().toISOString().slice(0, 16).replace("T", " ") +
        " UTC   ·   " +
        (i + 1) +
        " / " +
        pages.length,
      { font, x: 40, y: 29, size: 8, color },
    ),
  );
  pdf.setTitle(c.caseNumber + " · " + packet.title);
  return pdf.save();
}
function wrap(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const candidate = line ? line + " " + word : word;
    if (font.widthOfTextAtSize(candidate, size) <= width) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const ch of word) {
      if (font.widthOfTextAtSize(line + ch, size) > width) {
        lines.push(line);
        line = "";
      }
      line += ch;
    }
  }
  lines.push(line);
  return lines;
}
