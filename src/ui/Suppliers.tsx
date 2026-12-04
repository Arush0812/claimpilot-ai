import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Building2, ChevronRight, Plus, ShieldCheck } from "lucide-react";
import { latestPolicy } from "../data/db";
import {
  anchors,
  displayDate,
  isoNow,
  labels,
  newId,
  requirements,
  type Policy,
  type Requirement,
  type Supplier,
} from "../domain/model";
import {
  Dialog,
  Empty,
  ErrorText,
  Field,
  Head,
  useAction,
  useWorkspace,
  values,
} from "./common";
import { PolicyAI } from "./Inference";
function SupplierForm({ s, close }: { s?: Supplier; close: () => void }) {
  const { data: d, notify, access } = useWorkspace(),
    a = useAction(),
    nav = useNavigate();
  return (
    <Dialog title={s ? "Edit supplier" : "Add supplier"} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const v = values(e.currentTarget);
          void a.run(async () => {
            const id = s?.id ?? newId();
            await access.write((ops) =>
              ops.saveSupplier({
                id,
                storeId: d.store.id,
                createdAt: s?.createdAt ?? isoNow(),
                name: v.name,
                contactEmail: v.email,
                notes: v.notes,
              }),
            );
            close();
            notify("Supplier saved");
            nav("/suppliers/" + id);
          });
        }}
      >
        <Field label="Company name">
          <input required name="name" maxLength={160} defaultValue={s?.name} />
        </Field>
        <Field label="Contact email">
          <input name="email" type="email" defaultValue={s?.contactEmail} />
        </Field>
        <Field label="Contact instructions and notes">
          <textarea name="notes" maxLength={2200} defaultValue={s?.notes} />
        </Field>
        <ErrorText text={a.error} />
        <button className="primary" disabled={a.busy}>
          Save supplier
        </button>
      </form>
    </Dialog>
  );
}
export function Suppliers() {
  const { data: d } = useWorkspace(),
    [add, setAdd] = useState(false);
  return (
    <>
      <Head
        title="Suppliers"
        desc="Manage supplier records and the policy versions used for claim review."
      >
        <button className="primary" onClick={() => setAdd(true)}>
          <Plus />
          Add supplier
        </button>
      </Head>
      <div className="suppliergrid">
        {d.suppliers.map((s) => (
          <Link className="panel vendor" to={"/suppliers/" + s.id} key={s.id}>
            <span className="producticon">
              <Building2 />
            </span>
            <h2>{s.name}</h2>
            <p>{s.notes || "No contact instructions recorded."}</p>
            <span>
              <ShieldCheck size={16} />
              {latestPolicy(d.policies, s.id)?.versionLabel ||
                "No approved policy"}
            </span>
            <div>
              {d.claims.filter((c) => c.supplierId === s.id).length} claims{" "}
              <ChevronRight size={16} />
            </div>
          </Link>
        ))}
      </div>
      {!d.suppliers.length && (
        <Empty title="No suppliers yet">
          <p>Add a supplier to start creating cases.</p>
        </Empty>
      )}
      {add && <SupplierForm close={() => setAdd(false)} />}
    </>
  );
}
export function SupplierDetail() {
  const { id } = useParams(),
    { data: d } = useWorkspace(),
    s = d.suppliers.find((s) => s.id === id);
  return s ? (
    <SupplierPage key={s.id} s={s} />
  ) : (
    <Empty title="Supplier not found">
      <Link to="/suppliers">All suppliers</Link>
    </Empty>
  );
}
function SupplierPage({ s }: { s: Supplier }) {
  const { data: d, notify, access } = useWorkspace(),
    nav = useNavigate(),
    a = useAction(),
    [edit, setEdit] = useState(false),
    [remove, setRemove] = useState(false),
    [editor, setEditor] = useState(false),
    policies = d.policies
      .filter((p) => p.supplierId === s.id)
      .sort((x, y) => y.createdAt.localeCompare(x.createdAt)),
    p = policies[0];
  return (
    <>
      <div className="breadcrumbs">
        <Link to="/suppliers">Suppliers</Link> / Policy record
      </div>
      <Head
        title={s.name}
        desc={[s.contactEmail, s.notes].filter(Boolean).join(" · ")}
      >
        <button onClick={() => setEdit(true)}>Edit supplier</button>
      </Head>
      <section className="panel pad">
        <div className="panelhead bare">
          <div>
            <span className="eyebrow">POLICY LIBRARY</span>
            <h2>Policy versions</h2>
          </div>
          <button className="primary" onClick={() => setEditor(true)}>
            <Plus />
            New version
          </button>
        </div>
        <p>
          Each saved version preserves its terms. Existing cases retain their
          selected version.
        </p>
        {policies.map((p) => (
          <details className="policyversion" key={p.id}>
            <summary>
              {p.versionLabel}{" "}
              <span>
                {p.approved ? "Approved" : "Draft"} · {displayDate(p.createdAt)}
              </span>
            </summary>
            <p>
              {p.sourceName} ·{" "}
              {p.approvedAt
                ? "Retailer approved " + displayDate(p.approvedAt)
                : "Awaiting approval"}
            </p>
            <blockquote>{p.sourceText || "Manually entered rules"}</blockquote>
            <p>
              {p.requiredEvidence
                .map((k) => (k === "other" ? p.customRequirement : labels[k]))
                .join(" · ") || "No document requirements recorded"}
            </p>
            <p>
              {p.reportingWindowDays === null
                ? "No reporting window recorded"
                : p.reportingWindowDays +
                  " days from " +
                  labels[p.reportingWindowAnchor]}
            </p>
          </details>
        ))}
        {!p && (
          <Empty title="No policy versions">
            <p>
              Add requirements and confirm the terms before using them for
              readiness.
            </p>
          </Empty>
        )}
      </section>
      {editor && (
        <PolicyEditor s={s} prior={p} close={() => setEditor(false)} />
      )}
      <button className="textbtn muted" onClick={() => setRemove(true)}>
        Remove supplier
      </button>
      {edit && <SupplierForm s={s} close={() => setEdit(false)} />}
      {remove && (
        <Dialog title="Remove supplier?" close={() => setRemove(false)}>
          <p>
            This removes {s.name} and its policy versions if no cases reference
            them.
          </p>
          <button
            className="danger"
            disabled={a.busy}
            onClick={() =>
              a.run(async () => {
                await access.write((ops) => ops.deleteSupplier(s));
                notify("Supplier removed");
                nav("/suppliers");
              })
            }
          >
            Confirm removal
          </button>
          <ErrorText text={a.error} />
        </Dialog>
      )}
    </>
  );
}
function PolicyEditor({
  s,
  prior,
  close,
}: {
  s: Supplier;
  prior?: Policy;
  close: () => void;
}) {
  const a = useAction(),
    { notify, access } = useWorkspace(),
    [text, setText] = useState(prior?.sourceText || ""),
    [req, setReq] = useState<Requirement[]>(prior?.requiredEvidence || []),
    [review, setReview] = useState(""),
    [approved, setApproved] = useState(false);
  return (
    <section className="panel pad">
      <h2>New policy version</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const v = values(e.currentTarget);
          void a.run(async () => {
            const at = isoNow();
            await access.write((ops) =>
              ops.savePolicy({
                id: newId(),
                supplierId: s.id,
                sourceText: text,
                sourceName: v.sourceName,
                versionLabel: v.versionLabel,
                approved,
                approvedAt: approved ? at : null,
                createdAt: at,
                effectiveDate: v.effectiveDate || null,
                requiredEvidence: req,
                customRequirement: v.custom || "",
                reportingWindowDays: v.days === "" ? null : Number(v.days),
                reportingWindowAnchor:
                  v.anchor as Policy["reportingWindowAnchor"],
              }),
            );
            notify(
              approved
                ? "Approved policy version saved"
                : "Draft policy version saved",
            );
            close();
          });
        }}
      >
        <div className="formgrid">
          <Field label="Version label">
            <input
              required
              name="versionLabel"
              maxLength={160}
              placeholder="Warranty terms v2"
            />
          </Field>
          <Field label="Source document">
            <input
              name="sourceName"
              defaultValue={prior?.sourceName}
              maxLength={160}
            />
          </Field>
          <Field label="Effective date">
            <input
              name="effectiveDate"
              type="date"
              defaultValue={prior?.effectiveDate || ""}
            />
          </Field>
        </div>
        <Field label="Supplier policy excerpt">
          <textarea
            maxLength={12000}
            rows={5}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setApproved(false);
            }}
          />
        </Field>
        <PolicyAI
          supplierId={s.id}
          text={text}
          apply={(key, detail, quote) => {
            setReview(detail + " — “" + quote + "”");
            setApproved(false);
            if (key !== "window" && !req.includes(key)) setReq([...req, key]);
          }}
        />
        {review && (
          <div className="notice">
            Review against the source, then confirm the fields below. {review}
          </div>
        )}
        <fieldset>
          <legend>Required documentation</legend>
          {requirements.map((k) => (
            <label key={k} className="check">
              <input
                type="checkbox"
                checked={req.includes(k)}
                onChange={(e) => {
                  setApproved(false);
                  setReq(
                    e.target.checked ? [...req, k] : req.filter((x) => x !== k),
                  );
                }}
              />
              {labels[k]}
            </label>
          ))}
          {req.includes("other") && (
            <Field label="Custom requirement">
              <input
                name="custom"
                required
                defaultValue={prior?.customRequirement || ""}
                maxLength={200}
              />
            </Field>
          )}
        </fieldset>
        <div className="formgrid">
          <Field label="Reporting window in days">
            <input
              name="days"
              type="number"
              min={0}
              max={36500}
              defaultValue={prior?.reportingWindowDays ?? ""}
            />
          </Field>
          <Field label="Window starts from">
            <select
              name="anchor"
              defaultValue={prior?.reportingWindowAnchor || "supplier_purchase"}
            >
              {anchors.map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={approved}
            onChange={(e) => setApproved(e.target.checked)}
          />
          I reviewed the source and approve these supplier rules
        </label>
        <ErrorText text={a.error} />
        <div className="actions">
          <button className="primary" disabled={a.busy}>
            {approved ? "Save approved version" : "Save draft version"}
          </button>
          <button type="button" onClick={close}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
