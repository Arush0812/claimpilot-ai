import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  File,
  FileCheck2,
  FileText,
  History,
  Paperclip,
  Pencil,
  ScanLine,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { audit, latestPolicy } from "../data/db";
import { samplePhoto } from "../data/demo";
import {
  categories,
  displayDate,
  formatMoney,
  labels,
  localDay,
  newId,
  stateNames,
  toMinor,
  type Claim,
  type Evidence,
  type Status,
} from "../domain/model";
import { closed, nextStates, readiness } from "../domain/rules";
import { letter } from "../domain/letter";
import { download } from "../services/download";
import { CaseForm } from "./CaseForm";
import { NoteAI } from "./Inference";
import {
  Badge,
  Dialog,
  Empty,
  ErrorText,
  Field,
  Head,
  useAction,
  useWorkspace,
  values,
} from "./common";
const tabs = [
  ["Overview", ClipboardList],
  ["Evidence", Paperclip],
  ["AI review", Sparkles],
  ["Claim packet", FileText],
  ["History", History],
] as const;
export function CaseDetail() {
  const { id } = useParams(),
    { data: d } = useWorkspace(),
    c = d.claims.find((c) => c.id === id);
  if (!c)
    return (
      <Empty title="Claim not found">
        <Link to="/cases">Back to claims</Link>
      </Empty>
    );
  return <Detail key={id} c={c} />;
}
function Detail({ c }: { c: Claim }) {
  const { data: d } = useWorkspace(),
    [params, setParams] = useSearchParams(),
    tab = params.get("tab") || "Overview",
    [editing, setEditing] = useState(false);
  const s = d.suppliers.find((s) => s.id === c.supplierId)!,
    p = d.policies.find((p) => p.id === c.policyVersionId),
    r = readiness(c, p, d.files);
  if (editing) return <CaseForm claim={c} done={() => setEditing(false)} />;
  return (
    <>
      <div className="breadcrumbs">
        <Link to="/cases">Claims</Link> / {c.caseNumber}
      </div>
      <Head title={c.productName} desc={c.caseNumber + " · " + s.name}>
        {!closed(c.status) && (
          <button className="secondary" onClick={() => setEditing(true)}>
            <Pencil />
            Edit claim
          </button>
        )}
      </Head>
      <div className="summary">
        <Badge status={c.status} />
        <span>
          <FileCheck2 size={17} />
          {labels[r.state]}
        </span>
        <span>
          Potential{" "}
          {formatMoney(
            c.useCostEstimate ? c.supplierCostMinor : null,
            c.currency,
          )}
        </span>
      </div>
      <nav className="tabs" aria-label="Claim sections">
        {tabs.map(([name, Icon]) => (
          <button
            key={name}
            aria-current={tab === name ? "page" : undefined}
            onClick={() => setParams({ tab: name })}
          >
            <Icon size={17} />
            {name}
          </button>
        ))}
      </nav>
      {tab === "Overview" ? (
        <div className="twocol">
          <section className="panel pad">
            <h2>Case overview</h2>
            <h3>Confirmed description</h3>
            <p>{c.confirmedIssueSummary || "Awaiting retailer review."}</p>
            <h3>Original issue note</h3>
            <blockquote>{c.rawIssueNote}</blockquote>
            <dl>
              {Object.entries({
                "Serial number": c.serialNumber,
                Model: c.modelNumber,
                SKU: c.sku,
                "Invoice reference": c.supplierInvoiceNumber,
                "Supplier purchase": displayDate(c.supplierPurchaseDate),
                "Customer return": displayDate(c.customerReturnDate),
                "Customer resolution": c.customerResolution,
                "Requested outcome": c.requestedOutcome,
                "Follow-up due": displayDate(c.followUpDueDate),
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v || "Not provided"}</dd>
                </div>
              ))}
            </dl>
          </section>
          <Checklist c={c} />
        </div>
      ) : tab === "Evidence" ? (
        <div className="twocol">
          <EvidencePanel c={c} />
          <Checklist c={c} />
        </div>
      ) : tab === "AI review" ? (
        <NoteAI c={c} />
      ) : tab === "Claim packet" ? (
        <Packet c={c} />
      ) : tab === "History" ? (
        <HistoryPanel c={c} />
      ) : (
        <Empty title="Unknown case section" />
      )}
    </>
  );
}
function Checklist({ c }: { c: Claim }) {
  const { data: d, notify, access } = useWorkspace(),
    a = useAction(),
    p = d.policies.find((p) => p.id === c.policyVersionId),
    current = latestPolicy(d.policies, c.supplierId),
    r = readiness(c, p, d.files);
  return (
    <section className="panel pad">
      <span className="eyebrow">POLICY CHECKLIST</span>
      <h2>{labels[r.state]}</h2>
      <p>
        {p?.versionLabel ||
          "Select an approved supplier policy to evaluate this claim."}
      </p>
      <div className="meter">
        <i
          style={{
            width:
              (r.items.length ? (r.complete / r.items.length) * 100 : 0) + "%",
          }}
        />
      </div>
      <small>
        {r.complete} of {r.items.length} requirements complete
      </small>
      {r.items.map((i) => (
        <div className={"req " + (i.ok ? "ok" : "")} key={i.key}>
          {i.ok ? <CheckCircle2 size={19} /> : <ScanLine size={19} />}
          <div>
            <b>{i.label}</b>
            <small>{i.ok ? "Confirmed" : i.hint}</small>
            {i.key === "other" && !closed(c.status) && (
              <button
                disabled={a.busy}
                onClick={() =>
                  a.run(() =>
                    access.write((ops) =>
                      ops.editClaim(c, { customConfirmed: !c.customConfirmed }),
                    ),
                  )
                }
              >
                {c.customConfirmed
                  ? "Undo confirmation"
                  : "Confirm requirement"}
              </button>
            )}
          </div>
        </div>
      ))}
      {p && (
        <div className="notice">
          {labels[r.windowStatus]}
          {p.reportingWindowDays !== null
            ? " · " +
              p.reportingWindowDays +
              " days from " +
              labels[p.reportingWindowAnchor].toLowerCase()
            : ""}
          <small>Compared with the recorded customer return date.</small>
        </div>
      )}
      {r.warnings.map((w) => (
        <p className="notice" key={w}>
          {w}
        </p>
      ))}
      {current &&
        current.id !== c.policyVersionId &&
        ["draft", "ready", "needs_evidence"].includes(c.status) && (
          <button
            disabled={a.busy}
            onClick={() =>
              a.run(async () => {
                await access.write((ops) => ops.adoptPolicy(c, current));
                notify("Approved policy selected for this case");
              })
            }
          >
            Use approved version {current.versionLabel}
          </button>
        )}
      <Link className="textbtn" to={"/suppliers/" + c.supplierId}>
        Review supplier rules
      </Link>
      <ErrorText text={a.error} />
    </section>
  );
}
function Attachment({ f, c }: { f: Evidence; c: Claim }) {
  const { access } = useWorkspace();
  const [url, setUrl] = useState(""),
    [remove, setRemove] = useState(false),
    a = useAction();
  useEffect(() => {
    if (!f.content) return;
    const u = URL.createObjectURL(f.content);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [f.content]);
  return (
    <div className="attachment">
      {f.mimeType.startsWith("image/") && url ? (
        <a href={url} target="_blank" rel="noreferrer">
          <img src={url} alt={"Preview of " + f.fileName} />
        </a>
      ) : (
        <FileText />
      )}
      <div className="grow">
        <b>{f.fileName}</b>
        <small>
          {labels[f.category]} · {Math.ceil(f.sizeBytes / 1024)} KB ·{" "}
          {f.verifiedByUser ? "Verified" : "Unverified"}
        </small>
        <div className="actions">
          {f.content ? (
            <a href={url} download={f.fileName}>
              Download
            </a>
          ) : (
            <button
              className="textbtn"
              disabled={a.busy}
              onClick={() =>
                a.run(async () =>
                  download(await access.openEvidence(f), f.fileName),
                )
              }
            >
              {a.busy ? "Downloading…" : "Download original"}
            </button>
          )}
          {!closed(c.status) && (
            <>
              <button
                className="textbtn"
                disabled={a.busy}
                onClick={() =>
                  a.run(() =>
                    access.write((ops) => ops.updateEvidence(c, f, false)),
                  )
                }
              >
                {f.verifiedByUser ? "Unverify" : "Verify file"}
              </button>
              <button
                className="iconbtn"
                aria-label={"Remove " + f.fileName}
                onClick={() => setRemove(true)}
              >
                <Trash2 size={16} />
              </button>
            </>
          )}
        </div>
        <ErrorText text={a.error} />
      </div>
      {remove && (
        <Dialog title="Remove attachment?" close={() => setRemove(false)}>
          <p>
            Removing {f.fileName} recalculates this claim’s evidence checklist.
          </p>
          <button
            className="danger"
            disabled={a.busy}
            onClick={() =>
              a.run(async () => {
                await access.write((ops) => ops.updateEvidence(c, f, true));
                setRemove(false);
              })
            }
          >
            Remove file
          </button>
          <ErrorText text={a.error} />
        </Dialog>
      )}
    </div>
  );
}
function EvidencePanel({ c }: { c: Claim }) {
  const { data: d, notify, access } = useWorkspace(),
    a = useAction(),
    [cat, setCat] = useState<Evidence["category"]>("defect_photo"),
    files = d.files.filter((f) => f.claimId === c.id),
    [pending, setPending] = useState<{
      file: File;
      category: Evidence["category"];
      id: string;
    } | null>(null);
  const saveFile = ({ file, category, id }: NonNullable<typeof pending>) =>
    a.run(async () => {
      if (!files.some((existing) => existing.id === id))
        await access.write((ops) => ops.addEvidence(c, file, category, id));
      setPending(null);
      notify(
        access.account
          ? "Original attachment saved to your account"
          : "Attachment saved locally",
      );
    });
  return (
    <section className="panel pad">
      <h2>Evidence files</h2>
      <p>
        {access.account
          ? "Original files are saved to your private account."
          : "Files stay in this browser."}{" "}
        Verify each attachment after inspection.
      </p>
      {!closed(c.status) && (
        <>
          <Field label="Attachment category">
            <select
              value={cat}
              onChange={(e) => setCat(e.target.value as Evidence["category"])}
            >
              {categories.map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
            </select>
          </Field>
          <label className="upload">
            <Upload />
            <b>Attach local evidence</b>
            <small>JPEG, PNG or PDF · up to 10 MB</small>
            <input
              aria-label="Attach local evidence"
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              disabled={a.busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) {
                  const selected = { file: f, category: cat, id: newId() };
                  setPending(selected);
                  void saveFile(selected);
                }
              }}
            />
          </label>
          {pending &&
            (a.busy ? (
              <p role="status">Saving attachment…</p>
            ) : (
              <button onClick={() => saveFile(pending)}>
                Retry {pending.file.name}
              </button>
            ))}
          {d.store.isDemo && (
            <a
              className="textbtn"
              href={samplePhoto}
              download="demo_defect_photo.png"
            >
              Download sample defect photo
            </a>
          )}
        </>
      )}
      <ErrorText text={a.error} />
      {files.length ? (
        files.map((f) => <Attachment f={f} c={c} key={f.id} />)
      ) : (
        <Empty title="No attachments yet" />
      )}
    </section>
  );
}
function Packet({ c }: { c: Claim }) {
  const { data: d, notify, access } = useWorkspace(),
    a = useAction(),
    s = d.suppliers.find((s) => s.id === c.supplierId)!;
  const [body, setBody] = useState(() => c.packetBody ?? letter(c, s));
  const submitted = d.events.some(
    (e) => e.claimId === c.id && e.kind === "externally_submitted",
  );
  return (
    <div className="twocol">
      <section className="panel pad">
        <span className="eyebrow">SUPPLIER REVIEW REQUEST</span>
        <h2>Claim packet</h2>
        <p className="notice">
          {submitted ? "External submission recorded" : "Draft — not submitted"}
          {d.store.isDemo ? " · Sample data" : ""}
        </p>
        <Field label="Cover letter">
          <textarea
            rows={10}
            maxLength={3600}
            readOnly={closed(c.status)}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </Field>
        <h3>Attachment manifest</h3>
        {d.files
          .filter((f) => f.claimId === c.id)
          .map((f) => (
            <p key={f.id}>
              <File size={14} /> {f.fileName} ·{" "}
              {f.verifiedByUser ? "Verified" : "Unverified"}
            </p>
          ))}
        {!d.files.some((f) => f.claimId === c.id) && (
          <p>No attachments recorded.</p>
        )}
        <p>
          Export the packet and send the originals through the supplier’s
          process.
        </p>
        <div className="actions">
          <button
            className="primary"
            disabled={a.busy}
            onClick={() =>
              a.run(async () => {
                const pdf = await import("../services/packet");
                const bytes = await pdf.makePDF(d, c, body);
                await access.write(async (ops) => {
                  if (!closed(c.status) && body !== c.packetBody)
                    await ops.editClaim(c, { packetBody: body });
                  await ops.appendEvent(
                    audit(c.id, "packet_exported", "PDF exported locally"),
                  );
                });
                download(
                  new Blob([Uint8Array.from(bytes)], {
                    type: "application/pdf",
                  }),
                  c.caseNumber + ".pdf",
                );
                notify(
                  submitted
                    ? "Packet exported · submission previously recorded"
                    : "Packet exported — not submitted",
                );
              })
            }
          >
            <Download />
            Export PDF
          </button>
          {!closed(c.status) && (
            <button
              disabled={a.busy}
              onClick={() =>
                a.run(async () => {
                  await access.write((ops) =>
                    ops.editClaim(c, { packetBody: body }),
                  );
                  notify("Cover letter saved");
                })
              }
            >
              Save letter
            </button>
          )}
          <button
            disabled={a.busy}
            onClick={() =>
              a.run(async () => {
                await navigator.clipboard.writeText(body);
                notify("Letter copied");
              })
            }
          >
            Copy letter
          </button>
        </div>
        <ErrorText text={a.error} />
      </section>
      <Checklist c={c} />
    </div>
  );
}
function HistoryPanel({ c }: { c: Claim }) {
  const { data: d, notify, access } = useWorkspace(),
    a = useAction(),
    [to, setTo] = useState<Status | "">(""),
    [fulfillment, setFulfillment] = useState("credit_received"),
    options = nextStates(c.status),
    events = d.events
      .filter((e) => e.claimId === c.id)
      .sort((a, b) => b.at.localeCompare(a.at));
  return (
    <div className="twocol">
      <section className="panel pad">
        <h2>Workflow & follow-up</h2>
        <p>
          Record what happened outside ClaimPilot. The supplier determines the
          outcome.
        </p>
        <Badge status={c.status} />
        {options.length > 0 && (
          <Field label="Next workflow state">
            <select
              value={to}
              onChange={(e) => setTo(e.target.value as Status)}
            >
              <option value="">Select a change</option>
              {options.map((s) => (
                <option key={s} value={s}>
                  {stateNames[s]}
                </option>
              ))}
            </select>
          </Field>
        )}
        {to && (
          <Dialog
            title={"Record " + stateNames[to].toLowerCase()}
            close={() => {
              setTo("");
              a.setError("");
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const v = values(e.currentTarget);
                void a.run(async () => {
                  await access.write((ops) =>
                    ops.transition(c, {
                      to,
                      date: v.date,
                      notes: v.notes,
                      channel: v.channel,
                      reference: v.reference,
                      followUp: v.due || undefined,
                      fulfillment:
                        to === "resolved"
                          ? (fulfillment as
                              "credit_received" | "replacement_received")
                          : undefined,
                      amountMinor: v.amount ? toMinor(v.amount) : null,
                      quantity: v.quantity ? Number(v.quantity) : null,
                    }),
                  );
                  setTo("");
                  notify("Workflow change recorded");
                });
              }}
            >
              <Field label="Event date">
                <input
                  required
                  type="date"
                  name="date"
                  max={localDay()}
                  defaultValue={localDay()}
                />
              </Field>
              {to === "submitted" && (
                <>
                  <Field label="External submission channel">
                    <input
                      name="channel"
                      maxLength={160}
                      required
                      placeholder="Supplier portal, email…"
                    />
                  </Field>
                  <Field label="Next follow-up">
                    <input type="date" name="due" />
                  </Field>
                </>
              )}
              <Field label="Supplier reference">
                <input name="reference" maxLength={160} />
              </Field>
              {to === "resolved" && (
                <>
                  <Field label="Fulfillment received">
                    <select
                      value={fulfillment}
                      onChange={(e) => setFulfillment(e.target.value)}
                    >
                      <option value="credit_received">Credit received</option>
                      <option value="replacement_received">
                        Replacement received
                      </option>
                    </select>
                  </Field>
                  {fulfillment === "credit_received" ? (
                    <Field label={"Actual credit (" + c.currency + ")"}>
                      <input
                        name="amount"
                        required
                        type="number"
                        min=".01"
                        step=".01"
                      />
                    </Field>
                  ) : (
                    <Field label="Replacement units received">
                      <input
                        name="quantity"
                        type="number"
                        min="1"
                        step="1"
                        required
                      />
                    </Field>
                  )}
                </>
              )}
              <Field label="Record notes">
                <textarea
                  name="notes"
                  maxLength={1800}
                  required={[
                    "approved_pending_fulfillment",
                    "rejected",
                    "withdrawn",
                    "needs_more_info",
                  ].includes(to)}
                />
              </Field>
              <ErrorText text={a.error} />
              <button className="primary" disabled={a.busy}>
                <Check />
                Confirm change
              </button>
            </form>
          </Dialog>
        )}
        {!closed(c.status) &&
          events.some((e) => e.kind === "externally_submitted") && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const due = values(e.currentTarget).due;
                void a.run(async () => {
                  await access.write((ops) => ops.schedule(c, due || null));
                  notify("Follow-up updated");
                });
              }}
            >
              <Field label="Follow-up due">
                <input
                  type="date"
                  name="due"
                  defaultValue={c.followUpDueDate || ""}
                />
              </Field>
              <button disabled={a.busy}>Save follow-up</button>
            </form>
          )}
        {!to && <ErrorText text={a.error} />}
      </section>
      <section className="panel pad">
        <h2>Case history</h2>
        {events.map((e) => (
          <div className="event" key={e.id}>
            <i />
            <div>
              <b>{e.kind.replaceAll("_", " ")}</b>
              <p>{e.notes}</p>
              <small>
                {displayDate(e.date)} {e.channel} {e.reference}{" "}
                {e.amountMinor !== null &&
                  formatMoney(e.amountMinor, e.currency || c.currency)}{" "}
                {e.quantity && e.quantity + " units"}
              </small>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
