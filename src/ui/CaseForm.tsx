import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Link, useNavigate } from "react-router-dom";
import { Save } from "lucide-react";
import { db } from "../data/db";
import {
  currency,
  fieldsSchema,
  localDay,
  messageOf,
  toMinor,
  type Claim,
} from "../domain/model";
import {
  Empty,
  ErrorText,
  Field,
  Head,
  useAction,
  useWorkspace,
  values,
} from "./common";
export function CaseForm({
  claim,
  done,
}: {
  claim?: Claim;
  done?: () => void;
}) {
  const { data: d, access } = useWorkspace();
  const key = d.store.id + "/form/" + (claim?.id ?? "new");
  const saved = useLiveQuery(
    async () =>
      access.account ? "" : ((await db.settings.get(key))?.value ?? ""),
    [key, access.account],
  );
  if (saved === undefined) return <p role="status">Loading draft…</p>;
  if (!d.suppliers.length)
    return (
      <>
        <Head title="New claim" />
        <Empty title="Add your first supplier">
          <p>
            A supplier connects this claim to its policy and evidence
            requirements.
          </p>
          <Link className="primary" to="/suppliers">
            Add supplier
          </Link>
        </Empty>
      </>
    );
  return (
    <Form key={key} claim={claim} draftKey={key} saved={saved} done={done} />
  );
}
function Form({
  claim,
  draftKey,
  saved,
  done,
}: {
  claim?: Claim;
  draftKey: string;
  saved: string;
  done?: () => void;
}) {
  const { data: d, notify, access } = useWorkspace(),
    nav = useNavigate(),
    a = useAction();
  const [initial] = useState(() => {
    const scratch = saved ? JSON.parse(saved) : {};
    return {
      ...claim,
      ...(claim
        ? {
            cost:
              claim.supplierCostMinor === null
                ? ""
                : String(claim.supplierCostMinor / 100),
            estimate: claim.useCostEstimate ? "on" : "",
          }
        : {}),
      ...scratch,
    } as Record<string, string>;
  });
  const [base] = useState(claim),
    [storage, setStorage] = useState(saved ? "Restored local draft" : "");
  const input = (key: string, label: string, type = "text", max = 160) => (
    <Field label={label}>
      <input
        name={key}
        type={type}
        defaultValue={initial[key] ?? ""}
        maxLength={max}
        required={key === "productName"}
        step={type === "number" ? "0.01" : undefined}
        min={type === "number" ? 0 : undefined}
      />
    </Field>
  );
  return (
    <>
      <Head
        title={claim ? "Edit claim" : "New claim"}
        desc="Start with a supplier, product and return note. Fill in the rest as evidence arrives."
      />
      <form
        className="panel pad"
        onChange={(e) => {
          if (access.account) {
            setStorage("Unsaved changes");
            return;
          }
          const v = values(e.currentTarget);
          v.estimate = v.estimate || "";
          void db.settings
            .put({ key: draftKey, value: JSON.stringify(v) })
            .then(
              () => setStorage("Draft saved locally"),
              (err) => setStorage(messageOf(err)),
            );
        }}
        onSubmit={(e) => {
          e.preventDefault();
          const v = values(e.currentTarget);
          void a.run(async () => {
            const f = fieldsSchema.parse({
              ...v,
              supplierId: base?.supplierId || v.supplierId,
              currency: v.currency,
              supplierCostMinor: toMinor(v.cost),
              useCostEstimate: v.estimate === "on",
              customConfirmed: base?.customConfirmed ?? false,
              issueCategory: base?.issueCategory ?? "",
              supplierPurchaseDate: v.supplierPurchaseDate || null,
              supplierDeliveryDate: v.supplierDeliveryDate || null,
              customerSaleDate: v.customerSaleDate || null,
              customerReturnDate: v.customerReturnDate || null,
            });
            if (
              f.customerReturnDate &&
              f.customerSaleDate &&
              f.customerReturnDate < f.customerSaleDate
            )
              throw Error("Customer return cannot precede the customer sale.");
            let id = base?.id;
            if (base) await access.write((ops) => ops.editClaim(base, f));
            else
              id = (await access.write((ops) => ops.createClaim(d.store, f)))
                .id;
            if (!access.account) await db.settings.delete(draftKey);
            notify(
              access.account
                ? "Case saved to your account"
                : "Case saved locally",
            );
            if (done) done();
            else nav("/cases/" + id);
          });
        }}
      >
        <h2>Product & supplier</h2>
        <div className="formgrid">
          <Field label="Supplier">
            <select
              name="supplierId"
              required
              defaultValue={initial.supplierId || ""}
              disabled={!!base}
            >
              <option value="" disabled>
                Select supplier
              </option>
              {d.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          {input("productName", "Product name")}
          {input("modelNumber", "Model number")}
          {input("sku", "SKU")}
          {input("serialNumber", "Serial number")}
          {input("supplierInvoiceNumber", "Supplier invoice reference")}
        </div>
        <h2>Return details</h2>
        <Field label="Original issue note">
          <textarea
            name="rawIssueNote"
            minLength={10}
            maxLength={2500}
            required
            defaultValue={initial.rawIssueNote || ""}
            placeholder="Record the issue in the retailer’s own words…"
          />
        </Field>
        <Field label="Confirmed defect description">
          <textarea
            name="confirmedIssueSummary"
            maxLength={1000}
            defaultValue={initial.confirmedIssueSummary || ""}
            placeholder="Add after reviewing the note with the retailer."
          />
        </Field>
        <div className="formgrid">
          {input("supplierPurchaseDate", "Supplier purchase date", "date")}
          {input("supplierDeliveryDate", "Supplier delivery date", "date")}
          {input("customerSaleDate", "Customer sale date", "date")}
          {input("customerReturnDate", "Customer return date", "date")}
          <Field label="Customer resolution">
            <select
              name="customerResolution"
              defaultValue={initial.customerResolution || "unknown"}
            >
              {[
                "unknown",
                "replaced",
                "refunded",
                "repaired",
                "none",
                "other",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
          <Field label="Requested supplier outcome">
            <select
              name="requestedOutcome"
              defaultValue={initial.requestedOutcome || "review"}
            >
              {["review", "credit", "replacement", "repair", "other"].map(
                (x) => (
                  <option key={x}>{x}</option>
                ),
              )}
            </select>
          </Field>
        </div>
        <h2>Supplier value</h2>
        <div className="formgrid">
          {input("cost", "Supplier unit cost", "number")}
          <Field label="Currency">
            <select
              name="currency"
              defaultValue={initial.currency || d.store.currency}
            >
              {currency.options.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Field>
        </div>
        <label className="check">
          <input
            name="estimate"
            type="checkbox"
            defaultChecked={initial.estimate === "on"}
          />
          Use supplier cost as the potential credit estimate
        </label>
        {Object.entries(initial).some(
          ([k, v]) => k.endsWith("Date") && v > localDay(),
        ) && (
          <p className="notice">
            Review future dates before preparing the packet.
          </p>
        )}
        <ErrorText text={a.error} />
        <div className="formfoot">
          <button className="primary" disabled={a.busy}>
            <Save />
            Save and review
          </button>
          <span role="status">{storage}</span>
        </div>
      </form>
    </>
  );
}
