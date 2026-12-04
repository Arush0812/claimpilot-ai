import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir, readFile } from "node:fs/promises";
async function demo(page: Page, url = "/") {
  await page.goto(url);
  await page
    .getByRole("button", { name: "Explore sample store", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Your claim desk" }),
  ).toBeVisible();
}
async function keyboard(page: Page) {
  await demo(page);
  await page.getByRole("button", { name: /Keyboard K200/ }).click();
  await expect(
    page.getByRole("heading", { name: "Keyboard K200" }),
  ).toBeVisible();
}
async function change(page: Page, to: string, notes: string, amount?: string) {
  await page.getByLabel("Next workflow state").selectOption(to);
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Record notes").fill(notes);
  if (to === "submitted")
    await dlg
      .getByLabel("External submission channel")
      .fill("Retailer recorded portal submission");
  if (amount) await dlg.getByLabel(/Actual credit/).fill(amount);
  await dlg.getByRole("button", { name: "Confirm change" }).click();
  await expect(dlg).toHaveCount(0);
}

test("first visit previews a claim and opens it in the sample store", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /from store return to supplier claim/i }),
  ).toBeVisible();
  for (const width of [1440, 768, 360]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  const preview = page.getByRole("region", {
    name: "Interactive sample claim preview",
  });
  await expect(preview.getByText("3 of 4 ready")).toBeVisible();
  await preview
    .getByRole("button", { name: "Try adding a sample photo" })
    .click();
  await expect(preview.getByText("4 of 4 ready")).toBeVisible();
  await preview.getByRole("button", { name: "AI review" }).click();
  await expect(
    preview.getByRole("heading", { name: "Review extracted details" }),
  ).toBeVisible();
  await preview.getByRole("button", { name: "Claim packet" }).click();
  await expect(preview.getByText("CP-2026-1042.pdf")).toBeVisible();
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    audit.violations.map((violation) => [
      violation.id,
      violation.nodes.map((node) => node.target),
    ]),
  ).toEqual([]);
  await preview.getByRole("button", { name: "Open sample claim" }).click();
  await expect(
    page.getByRole("heading", { name: "Keyboard K200" }),
  ).toBeVisible();
  await expect(
    page.getByText("Sample data", { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByText("Needs evidence", { exact: true }).first(),
  ).toBeVisible();
});

test("sample keyboard evidence is reversible, PDF is readable and the shell reopens offline", async ({
  page,
  context,
}, info) => {
  const errors: string[] = [],
    external: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (
      /^https?:/.test(r.url()) &&
      !r.url().startsWith("http://127.0.0.1:4178")
    )
      external.push(new URL(r.url()).origin);
  });
  await keyboard(page);
  await page.getByRole("button", { name: "Evidence", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Needs evidence" }),
  ).toBeVisible();
  await page
    .getByLabel("Attach local evidence")
    .setInputFiles("fixtures/demo_defect_photo.png");
  await page.getByRole("button", { name: "Verify file", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Documentation ready for review" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Claim packet", exact: true }).click();
  await page
    .getByLabel("Cover letter")
    .fill("Please review this sample keyboard and its evidence.");
  const down = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export PDF" }).click();
  const pdf = await down,
    filename = info.outputPath("keyboard.pdf");
  await pdf.saveAs(filename);
  const parser = await import("pdfjs-dist/legacy/build/pdf.mjs"),
    doc = await parser.getDocument({
      data: new Uint8Array(await readFile(filename)),
      useSystemFonts: false,
    }).promise;
  let output = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const items = await (await doc.getPage(i)).getTextContent();
    output += items.items.map((x) => ("str" in x ? x.str : "")).join(" ");
  }
  for (const str of [
    "SAMPLE DATA",
    "DRAFT",
    "not submitted",
    "demo_defect_photo.png",
    "demo_invoice.pdf",
    "CP-2026-1042",
    "TechZone Electronics",
    "Please review this sample keyboard",
    "Not provided",
  ])
    expect(output).toContain(str);
  expect(doc.numPages).toBeLessThanOrEqual(3);
  await doc.destroy();
  await expect(
    page.getByRole("status").filter({ hasText: /Packet exported/ }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Cover letter")).toHaveValue(/sample keyboard/);
  await page.getByRole("button", { name: "Evidence", exact: true }).click();
  await page
    .getByRole("button", { name: "Remove demo_defect_photo.png" })
    .click();
  await page.getByRole("button", { name: "Remove file", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Needs evidence" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(
    page.getByText("Removed demo_defect_photo.png", { exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/Offline · loaded local records/)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Keyboard K200" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});
test("empty retailer setup through supplier approval, submission and fulfilled credit", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Set up my store" }).click();
  await page.getByLabel("Store name").fill("QA Retail");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.getByRole("link", { name: "Suppliers", exact: true }).click();
  await page.getByRole("button", { name: "Add supplier" }).click();
  await page.getByLabel("Company name").fill("QA Parts");
  await page.getByRole("button", { name: "Save supplier" }).click();
  await page.getByRole("button", { name: "New version" }).click();
  await page.getByLabel("Version label").fill("QA v1");
  await page
    .getByLabel("Supplier policy excerpt")
    .fill("Include the product serial number.");
  await page.getByLabel("Serial number", { exact: true }).check();
  await page.getByLabel(/I reviewed the source/).check();
  await page.getByRole("button", { name: "Save approved version" }).click();
  await expect(page.getByText("QA v1", { exact: false }).first()).toBeVisible();
  await page
    .getByRole("complementary")
    .getByRole("link", { name: "Claims", exact: true })
    .click();
  await page.getByRole("button", { name: "New claim" }).click();
  await page
    .getByRole("combobox", { name: "Supplier", exact: true })
    .selectOption({ label: "QA Parts" });
  await page.getByLabel("Product name", { exact: true }).fill("Test keyboard");
  await page.getByLabel("Serial number").fill("001-ABC");
  await page
    .getByLabel("Original issue note")
    .fill("Customer reported that three keys stopped working.");
  await page.getByLabel("Supplier unit cost").fill("950");
  await page.getByLabel(/Use supplier cost/).check();
  await page.getByRole("button", { name: "Save and review" }).click();
  await expect(
    page.getByRole("heading", { name: "Documentation ready for review" }),
  ).toBeVisible();
  const url = page.url();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await change(page, "ready", "Documentation reviewed");
  await change(page, "submitted", "Submitted externally");
  await page.getByLabel("Follow-up due").fill("2026-12-01");
  await page.getByRole("button", { name: "Save follow-up" }).click();
  await expect(
    page.getByText("Follow-up scheduled for 2026-12-01"),
  ).toBeVisible();
  await change(
    page,
    "approved_pending_fulfillment",
    "Supplier authorized a credit",
  );
  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  await expect(page.locator(".ledger")).toContainText("Confirmed credit ₹0");
  await page.goto(url + "?tab=History");
  await change(page, "resolved", "Credit note received", "950");
  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  await page.reload();
  await expect(page.locator(".ledger")).toContainText("Confirmed credit ₹950");
  await expect(page.locator(".ledger")).toContainText(
    "Open potential estimate —",
  );
});
test("AI without config, explicit fixture review, unknown case and filters", async ({
  page,
}) => {
  await keyboard(page);
  await page.getByRole("button", { name: "AI review", exact: true }).click();
  await page.getByRole("button", { name: "Analyze note", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(/configur/i);
  await page.getByRole("button", { name: "Show simulated example" }).click();
  await expect(page.locator(".proposal .source")).toContainText("simulated");
  await expect(
    page.getByRole("button", { name: "Apply selected fields" }),
  ).toBeDisabled();
  await page.getByLabel("Serial number", { exact: true }).check();
  await page.getByLabel("Proposed serial number").fill("000-HUMAN");
  await page.getByRole("button", { name: "Apply selected fields" }).click();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(page.getByText("000-HUMAN")).toBeVisible();
  await page
    .getByRole("complementary")
    .getByRole("link", { name: "Claims", exact: true })
    .click();
  await page.getByLabel("Search claims").fill("no matching item");
  await expect(
    page.getByRole("heading", { name: "No matching claims" }),
  ).toBeVisible();
  await page.goto("/cases/missing");
  await expect(
    page.getByRole("heading", { name: "Claim not found" }),
  ).toBeVisible();
});
test("cloud policy confirmation shows exact prompt, cancel sends zero and quota failure sends once", async ({
  page,
}) => {
  let calls = 0;
  await page.route("**/src/ai/firebase.ts*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: "export async function infer(kind,mode,text,token){if(!token.includes(text))throw Error('Consent mismatch');await fetch('/test-only-call',{method:'POST'});throw Error('Cloud quota reached (429). Continue manually and try later.')}",
    }),
  );
  await page.route("**/test-only-call", (route) => {
    calls++;
    return route.fulfill({ status: 200, body: "ok" });
  });
  await demo(page, "http://127.0.0.1:4179/");
  await page.getByRole("link", { name: "Suppliers", exact: true }).click();
  await page.getByRole("link", { name: /Aster Distribution/ }).click();
  await page.getByRole("button", { name: "New version" }).click();
  const excerpt = "A retailer must include its supplier invoice.";
  await page.getByLabel("Supplier policy excerpt").fill(excerpt);
  await page
    .getByRole("button", { name: "Propose rules using cloud AI" })
    .click();
  await expect(page.getByRole("dialog")).toContainText(excerpt);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  expect(calls).toBe(0);
  await page
    .getByRole("button", { name: "Propose rules using cloud AI" })
    .click();
  await page.getByRole("button", { name: "Consent and analyze" }).click();
  await expect(page.getByRole("alert")).toContainText("429");
  expect(calls).toBe(1);
  await expect(page.getByLabel("Supplier policy excerpt")).toHaveValue(excerpt);
});
test("responsive sample dashboard, keyboard and accessibility checks", async ({
  page,
}) => {
  await demo(page);
  await expect(page.locator(".toast")).toHaveCount(0);
  await mkdir("docs/screenshots", { recursive: true });
  for (const width of [1440, 768, 375, 360]) {
    await page.setViewportSize({ width, height: 960 });
    await expect(
      page.getByRole("heading", { name: "Attention queue" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (width !== 360)
      await page.screenshot({
        path: "docs/screenshots/sample-dashboard-" + width + ".png",
        fullPage: true,
      });
  }
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("complementary")
    .getByRole("link", { name: "Claims", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Claims", exact: true }),
  ).toBeVisible();
  await page.goto("/dashboard");
  await page.setViewportSize({ width: 1440, height: 960 });
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});
