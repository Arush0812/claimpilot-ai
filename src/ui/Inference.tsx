import { useLiveQuery } from "dexie-react-hooks";
import { analysesFor } from "../data/analyses";
import { accountAnalyses } from "../data/account";
import { useState } from "react";
import { Cloud, HardDrive, Sparkles } from "lucide-react";
import { audit } from "../data/db";
import { closed } from "../domain/rules";
import { type Claim } from "../domain/model";
import { configured, fixturesEnabled } from "../ai/config";
import {
  fieldNames,
  promptFor,
  type Field as NoteField,
  type Mode,
  type NoteResult,
  type PolicyResult,
} from "../ai/contracts";
import { sampleExtraction } from "../ai/fixture";
import { Dialog, ErrorText, Field, useAction, useWorkspace } from "./common";
export function Source({
  source,
  elapsed,
}: {
  source: string | null;
  elapsed?: number;
}) {
  return (
    <div className="source">
      {source === "FIXTURE"
        ? "Sample result — simulated"
        : source === "on_device"
          ? "ON_DEVICE · verified by SDK"
          : source === "in_cloud"
            ? "IN_CLOUD · verified by SDK"
            : "SDK source unavailable"}
      {elapsed !== undefined ? " · " + (elapsed / 1000).toFixed(2) + " s" : ""}{" "}
      · JSON validated
    </div>
  );
}
function Consent({
  prompt,
  close,
  confirm,
  busy,
}: {
  prompt: string;
  close: () => void;
  confirm: () => void;
  busy: boolean;
}) {
  return (
    <Dialog title="Review cloud request" close={close}>
      <p>
        This action may send the following text to Google through Firebase AI
        Logic and use project quota. Files and case history are excluded.
      </p>
      <pre className="prompt">{prompt}</pre>
      <p>Consent applies to this request only.</p>
      <div className="actions">
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          disabled={busy}
          className="primary"
          onClick={confirm}
        >
          <Cloud />
          Consent and analyze
        </button>
      </div>
    </Dialog>
  );
}
export function NoteAI({ c }: { c: Claim }) {
  const { notify, data: d, access, accountRow } = useWorkspace(),
    a = useAction(),
    [mode, setMode] = useState<Mode>("ONLY_ON_DEVICE"),
    [consent, setConsent] = useState<string | null>(null),
    [progress, setProgress] = useState<number | null>(null),
    [local, setLocal] = useState(""),
    [result, setResult] = useState<{
      note: NoteResult;
      source: string | null;
      elapsed?: number;
      revision: number;
      key: string;
    } | null>(null),
    [selected, choose] = useState<Partial<Record<NoteField, boolean>>>({}),
    [edited, setEdited] = useState<Partial<Record<NoteField, string>>>({}),
    [text, setText] = useState(c.rawIssueNote);
  const log =
    useLiveQuery(
      () => (access.account ? [] : analysesFor(d.store.id, c.id)),
      [d.store.id, c.id, access.account],
    ) ?? [];
  const history = accountRow ? accountAnalyses(accountRow, c.id) : log;
  async function analyze(token: string | null) {
    setConsent(null);
    await a.run(async () => {
      setResult(null);
      setProgress(null);
      const { infer } = await import("../ai/firebase");
      const r = await infer("note", mode, text, token, setProgress);
      if (r.kind !== "note") throw Error("Unexpected output.");
      const key = await access.write(async (ops, database) =>
        database.transaction("rw", database.tables, async () => {
          await ops.appendEvent(
            audit(
              c.id,
              "ai_proposed",
              "Validated note proposal · " +
                (r.source || "source unavailable") +
                " · " +
                mode +
                " · prompt v1",
            ),
          );
          return ops.recordAnalysis(
            d.store.id,
            c.id,
            "note",
            text,
            r.note,
            mode,
            r.source,
            r.elapsed,
          );
        }),
      );
      setResult({ ...r, revision: c.revision, key });
      choose({});
      setEdited({});
    });
  }
  return (
    <section className="panel pad">
      <div className="panelhead bare">
        <div>
          <span className="eyebrow">FIREBASE AI LOGIC</span>
          <h2>Review return note</h2>
        </div>
        <Sparkles />
      </div>
      <p>Review each quoted suggestion before applying it to the case.</p>
      {!configured && (
        <div className="notice">
          Firebase and App Check are not configured. Manual case editing is
          available.
        </div>
      )}
      <Field label="Text to analyze">
        <textarea
          maxLength={2500}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setResult(null);
          }}
        />
      </Field>
      <Field label="Inference route">
        <select
          value={mode}
          onChange={(e) => {
            setMode(e.target.value as Mode);
            setResult(null);
          }}
        >
          <option value="ONLY_ON_DEVICE">Local only · Gemini Nano</option>
          <option value="PREFER_ON_DEVICE">
            Hybrid · prefer local, allow cloud fallback
          </option>
        </select>
      </Field>
      <div className="actions">
        <button
          disabled={a.busy}
          onClick={() =>
            a.run(async () => {
              setLocal("Preparing local model…");
              try {
                await (
                  await import("../ai/firebase")
                ).initializeLocal(setProgress);
                setLocal("Local model initialized");
              } catch (e) {
                setLocal("Initialization incomplete");
                throw e;
              }
            })
          }
        >
          <HardDrive />
          Initialize local model
        </button>
        <button
          className="primary"
          disabled={a.busy || !text.trim()}
          onClick={() =>
            mode === "ONLY_ON_DEVICE"
              ? void analyze(null)
              : setConsent(promptFor("note", text))
          }
        >
          <Sparkles />
          {a.busy ? "Working…" : "Analyze note"}
        </button>
        {fixturesEnabled && d.store.isDemo && c.id === "case-1042" && (
          <button
            disabled={a.busy}
            onClick={() =>
              a.run(async () => {
                const s = sampleExtraction(text);
                choose({});
                setEdited({});
                const key = await access.write((ops) =>
                  ops.recordAnalysis(
                    d.store.id,
                    c.id,
                    "note",
                    text,
                    s.note,
                    "SIMULATED",
                    "FIXTURE",
                    null,
                  ),
                );
                setResult({ ...s, revision: c.revision, key });
              })
            }
          >
            Show simulated example
          </button>
        )}
      </div>
      <small role="status">
        {local}{" "}
        {progress !== null
          ? "Model download " + Math.round(progress * 100) + "%"
          : ""}
      </small>
      <ErrorText text={a.error} />
      {consent && (
        <Consent
          prompt={consent}
          close={() => setConsent(null)}
          confirm={() => void analyze(consent)}
          busy={a.busy}
        />
      )}
      {result && (
        <div className="proposal">
          <Source source={result.source} elapsed={result.elapsed} />
          {result.note.suggestions.map((s) => (
            <div className="suggestion" key={s.field}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!selected[s.field]}
                  onChange={(e) =>
                    choose({ ...selected, [s.field]: e.target.checked })
                  }
                />
                {fieldNames[s.field]}
              </label>
              <Field label={"Proposed " + fieldNames[s.field].toLowerCase()}>
                <input
                  value={edited[s.field] ?? s.value}
                  onChange={(e) =>
                    setEdited({ ...edited, [s.field]: e.target.value })
                  }
                />
              </Field>
              <small>Current value · {c[s.field] || "Not provided"}</small>
              <blockquote>{s.quote}</blockquote>
            </div>
          ))}
          {result.note.questions.map((q) => (
            <p key={q}>{q}</p>
          ))}
          <button
            className="primary"
            disabled={
              a.busy ||
              closed(c.status) ||
              !Object.values(selected).some(Boolean)
            }
            onClick={() =>
              a.run(async () => {
                if (result.revision !== c.revision)
                  throw Error(
                    "Case changed. Review the note again before applying edits.",
                  );
                const fields = Object.fromEntries(
                  result.note.suggestions
                    .filter((s) => selected[s.field])
                    .map((s) => [s.field, edited[s.field] ?? s.value]),
                );
                await access.write((ops, database) =>
                  database.transaction("rw", database.tables, async () => {
                    await ops.editClaim(
                      c,
                      fields,
                      "ai_applied",
                      "Retailer confirmed " +
                        Object.keys(fields).join(", ") +
                        " · " +
                        (result.source || "unknown source"),
                    );
                    await ops.markAnalysisReviewed(result.key);
                  }),
                );
                setResult(null);
                notify("Selected fields applied");
              })
            }
          >
            Apply selected fields
          </button>
        </div>
      )}
      {history.length > 0 && (
        <details className="policyversion">
          <summary>Past analyses ({history.length})</summary>
          {history.map((x) => (
            <div key={x.id}>
              <Source source={x.source} elapsed={x.elapsed ?? undefined} />
              <small>
                {x.at} · {x.acceptedAt ? "Selections applied" : "Proposal only"}
              </small>
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
export function PolicyAI({
  text,
  supplierId,
  apply,
}: {
  text: string;
  supplierId: string;
  apply: (
    key: PolicyResult["rules"][number]["key"],
    detail: string,
    quote: string,
  ) => void;
}) {
  const { data: d, access } = useWorkspace(),
    a = useAction(),
    [consent, setConsent] = useState<string | null>(null),
    [result, setResult] = useState<{
      policy: PolicyResult;
      source: string | null;
      elapsed: number;
      text: string;
    } | null>(null);
  return (
    <div className="policyai">
      <button
        type="button"
        disabled={a.busy || !text.trim()}
        onClick={() => setConsent(promptFor("policy", text))}
      >
        <Cloud />
        {a.busy ? "Analyzing…" : "Propose rules using cloud AI"}
      </button>
      <ErrorText text={a.error} />
      {consent && (
        <Consent
          prompt={consent}
          close={() => setConsent(null)}
          busy={a.busy}
          confirm={() => {
            const token = consent;
            setConsent(null);
            void a.run(async () => {
              setResult(null);
              const r = await (
                await import("../ai/firebase")
              ).infer("policy", "ONLY_IN_CLOUD", text, token, () => {});
              if (r.kind === "policy") {
                await access.write((ops) =>
                  ops.recordAnalysis(
                    d.store.id,
                    supplierId,
                    "policy",
                    text,
                    r.policy,
                    "ONLY_IN_CLOUD",
                    r.source,
                    r.elapsed,
                  ),
                );
                setResult({ ...r, text });
              }
            });
          }}
        />
      )}
      {result && result.text === text && (
        <div className="proposal">
          <Source source={result.source} elapsed={result.elapsed} />
          <h3>Unapproved rule proposals</h3>
          {result.policy.rules.map((r, i) => (
            <div key={i}>
              <p>{r.detail}</p>
              <blockquote>{r.quote}</blockquote>
              <button
                type="button"
                onClick={() => apply(r.key, r.detail, r.quote)}
              >
                Review this rule
              </button>
            </div>
          ))}
          {result.policy.questions.map((q) => (
            <p key={q}>{q}</p>
          ))}
        </div>
      )}
    </div>
  );
}
