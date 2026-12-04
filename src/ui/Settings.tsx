import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useNavigate } from "react-router-dom";
import { Database, Download, HardDrive, ShieldCheck } from "lucide-react";
import { backupData, clearStore, db, restore, selectStore } from "../data/db";
import { enterDemo } from "../data/demo";
import { configured, cloudModel, modelAvailability } from "../ai/config";
import { localDay } from "../domain/model";
import { download } from "../services/download";
import {
  Dialog,
  ErrorText,
  Field,
  Head,
  useAction,
  useWorkspace,
} from "./common";
import type { useAccount } from "./useAccount";
export function Settings({
  setup,
  account,
  openImport,
}: {
  setup: () => void;
  account: ReturnType<typeof useAccount>;
  openImport?: () => void;
}) {
  const { data: d, notify, access } = useWorkspace(),
    a = useAction(),
    nav = useNavigate(),
    [confirm, setConfirm] = useState(""),
    [typed, setTyped] = useState(""),
    [local, setLocal] = useState("Unchecked"),
    [progress, setProgress] = useState<number | null>(null),
    [size, setSize] = useState("Unavailable"),
    [attest, setAttest] = useState(false),
    [bench, setBench] = useState<number | null>(null);
  const stores = useLiveQuery(() => db.stores.toArray(), []) || [],
    facts =
      useLiveQuery(
        async () =>
          Object.fromEntries(
            (
              await db.settings.bulkGet([
                "lastInference",
                "lastAIError",
                "cloud/" + localDay(),
              ])
            )
              .filter((x) => !!x)
              .map((x) => [x.key, x.value]),
          ),
        [],
      ) || {},
    last = facts.lastInference ? JSON.parse(facts.lastInference) : null;
  useEffect(() => {
    void navigator.storage
      ?.estimate()
      .then((s) => {
        if (s.usage !== undefined)
          setSize((s.usage / 1048576).toFixed(2) + " MB");
      })
      .catch(() => {});
    void import("../ai/firebase").then((m) =>
      setAttest(m.diagnostics().appCheckInitialized),
    );
  }, []);
  return (
    <>
      <Head
        title="Workspace settings"
        desc="Manage workspace data, privacy and Firebase inference diagnostics."
      />
      <div className="twocol">
        <section className="panel pad">
          <Database />
          <h2>{access.account ? "Account workspace" : "Local workspace"}</h2>
          <p>
            {d.store.name} ·{" "}
            {d.store.isDemo ? "Synthetic sample data" : "Retailer workspace"}
          </p>
          <Field label="Switch workspace">
            <select
              value={d.store.id}
              onChange={(e) =>
                access.account
                  ? account.setSelected(e.target.value)
                  : a.run(() => selectStore(e.target.value))
              }
            >
              {(access.account ? account.stores : stores).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="actions">
            <button onClick={setup}>Create store</button>
            {!d.store.isDemo && (
              <button
                onClick={() =>
                  a.run(async () => {
                    await enterDemo();
                    account.setMode(false);
                    nav("/dashboard");
                  })
                }
              >
                Open sample store
              </button>
            )}
          </div>
          {account.owner && (
            <>
              <h3>Google account</h3>
              <p>
                Saved account workspaces are available on your other devices.
              </p>
              <div className="actions">
                {openImport && (
                  <button onClick={openImport}>
                    Import a browser workspace
                  </button>
                )}
                <button onClick={() => account.setMode(!access.account)}>
                  {access.account
                    ? "Use browser workspace"
                    : "Open account workspace"}
                </button>
                {access.account && (
                  <button onClick={() => void account.refresh()}>
                    Refresh account data
                  </button>
                )}
                <button
                  disabled={a.busy}
                  onClick={() => a.run(account.signOut)}
                >
                  Sign out
                </button>
              </div>
            </>
          )}
          <h3>Backup & restore</h3>
          <p>
            Unencrypted JSON includes private notes, history and a file
            manifest. Keep the original attachments separately. Restoring
            requires an unused workspace ID and reattaching the originals.
          </p>
          <div className="actions">
            <button
              onClick={() =>
                a.run(async () => {
                  download(
                    new Blob([JSON.stringify(backupData(d), null, 2)], {
                      type: "application/json",
                    }),
                    "claimpilot-backup.json",
                  );
                  notify("Workspace metadata exported");
                })
              }
            >
              <Download />
              Export JSON
            </button>
            <button
              onClick={() =>
                a.run(async () => {
                  const escape = (v: string) =>
                    '"' +
                    (/^[=+@\-\t\r]/.test(v) ? "'" : "") +
                    v.replaceAll('"', '""') +
                    '"';
                  const rows = [
                    [
                      "Case",
                      "Product",
                      "Status",
                      "Currency",
                      "Potential minor units",
                    ],
                    ...d.claims.map((c) => [
                      c.caseNumber,
                      c.productName,
                      c.status,
                      c.currency,
                      c.useCostEstimate
                        ? String(c.supplierCostMinor ?? "")
                        : "",
                    ]),
                  ];
                  download(
                    new Blob(
                      [
                        rows
                          .map((row) => row.map(escape).join(","))
                          .join("\r\n"),
                      ],
                      { type: "text/csv;charset=utf-8" },
                    ),
                    "claimpilot-cases.csv",
                  );
                })
              }
            >
              Export cases CSV
            </button>
          </div>
          {!access.account && (
            <Field label="Import workspace JSON">
              <input
                type="file"
                accept=".json,application/json"
                disabled={a.busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f)
                    void a.run(async () => {
                      if (f.size > 10485760)
                        throw Error("Backup exceeds 10 MB.");
                      await restore(JSON.parse(await f.text()));
                      notify(
                        "Metadata restored. Reattach original evidence files.",
                      );
                      nav("/dashboard");
                    });
                }}
              />
            </Field>
          )}
          {!access.account && <p>Estimated origin storage · {size}</p>}
          <div className="actions">
            {d.store.isDemo && (
              <button
                onClick={() => {
                  setTyped("");
                  setConfirm("RESET");
                }}
              >
                Reset sample store
              </button>
            )}
            <button
              onClick={() => {
                setTyped("");
                setConfirm("CLEAR");
              }}
            >
              {access.account
                ? "Delete account workspace"
                : "Clear this workspace"}
            </button>
          </div>
        </section>
        <section className="panel pad">
          <HardDrive />
          <h2>AI diagnostics</h2>
          <dl>
            {Object.entries({
              "Firebase web configuration": configured
                ? "Present"
                : "Missing configuration",
              "App Check client": attest
                ? "Initialized · server enforcement needs console verification"
                : "Not initialized",
              "On-device availability": local,
              "Cloud model": cloudModel,
              "Cloud-capable attempts today":
                (facts["cloud/" + localDay()] || "0") + " / 3",
              "Last validated SDK response": last
                ? (last.source ?? "Source unavailable") +
                  " · " +
                  last.elapsed +
                  " ms · " +
                  last.at
                : "No verified run",
              "Last inference error": facts.lastAIError || "None recorded",
            }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="actions">
            <button
              disabled={a.busy}
              onClick={() =>
                a.run(async () => setLocal(await modelAvailability()))
              }
            >
              Check local availability
            </button>
            <button
              disabled={a.busy}
              onClick={() =>
                a.run(async () => {
                  const m = await import("../ai/firebase");
                  await m.initializeLocal(setProgress);
                  setLocal("Initialized");
                  setAttest(m.diagnostics().appCheckInitialized);
                })
              }
            >
              Initialize local model
            </button>
            <button
              disabled={a.busy}
              onClick={() =>
                a.run(async () => {
                  const m = await import("../ai/firebase");
                  await m.infer(
                    "note",
                    "ONLY_ON_DEVICE",
                    "Keyboard stopped responding. Serial TEST-0001.",
                    null,
                    setProgress,
                  );
                  setAttest(true);
                  notify("Local-only diagnostic completed");
                })
              }
            >
              Run local test
            </button>
            <button
              disabled={a.busy}
              onClick={() =>
                a.run(async () => {
                  setBench(0);
                  const result = await (
                    await import("../ai/benchmark")
                  ).benchmark(setBench);
                  download(
                    new Blob([JSON.stringify(result, null, 2)], {
                      type: "application/json",
                    }),
                    "claimpilot-device-benchmark.json",
                  );
                  notify("Local benchmark report exported");
                })
              }
            >
              Run local benchmark
            </button>
          </div>
          {bench !== null && (
            <p role="status">
              Synthetic benchmark · {bench} of 22 notes completed
            </p>
          )}
          {progress !== null && (
            <p role="status">Download {Math.round(progress * 100)}%</p>
          )}
          <p>
            Local-only is the default. Hybrid fallback and cloud policy review
            require fresh consent for the displayed text. The browser limit
            counts each cloud-capable attempt.
          </p>
        </section>
      </div>
      <ErrorText text={a.error} />
      {confirm && (
        <Dialog
          title={
            confirm === "RESET"
              ? "Reset fictional sample data?"
              : access.account
                ? "Delete this account workspace from all devices?"
                : "Clear this local workspace?"
          }
          close={() => setConfirm("")}
        >
          <p>
            This removes cases, policy versions, files and history for{" "}
            {d.store.name}. Export anything you need first.
          </p>
          <Field label={"Type " + confirm + " to confirm"}>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} />
          </Field>
          <button
            className="danger"
            disabled={typed !== confirm || a.busy}
            onClick={() =>
              a.run(async () => {
                if (access.account) await account.remove();
                else await clearStore(d.store);
                if (confirm === "RESET") await enterDemo();
                nav("/");
                setConfirm("");
                notify("Workspace updated");
              })
            }
          >
            Confirm {confirm.toLowerCase()}
          </button>
          <ErrorText text={a.error} />
        </Dialog>
      )}
    </>
  );
}
export function About() {
  return (
    <>
      <Head
        title="How ClaimPilot works"
        desc="A retailer’s guide to preparing and tracking supplier warranty claims."
      />
      <section className="panel pad guide">
        <ShieldCheck />
        <h2>From return to supplier response</h2>
        <ol>
          <li>
            <b>Record the supplier’s terms.</b> Add a supplier and approve a
            version of its policy. Each claim retains the version you choose.
          </li>
          <li>
            <b>Capture a return.</b> Save the note, supplier invoice reference
            and known dates. On compatible Chrome, request local extraction and
            review its quotations.
          </li>
          <li>
            <b>Verify the evidence.</b> Attach originals, inspect each file, and
            complete the checklist. Only the supplier decides coverage.
          </li>
          <li>
            <b>Prepare the packet.</b> Review the cover letter, export the PDF,
            and send it with the originals outside ClaimPilot.
          </li>
          <li>
            <b>Record the outcome.</b> Enter the submission channel, supplier
            response and actual fulfillment. Analytics count received credit and
            replacement units separately.
          </li>
        </ol>
        <h3>Storage & privacy</h3>
        <p>
          Records and files live in this browser’s IndexedDB. Clearing browser
          data or switching profiles can make them unavailable. JSON exports
          contain unencrypted private data. Only the text you consent to in a
          hybrid or cloud request goes to Firebase AI Logic.
        </p>
        <a
          href="https://firebase.google.com/docs/ai-logic/hybrid/web/get-started"
          target="_blank"
          rel="noreferrer"
        >
          Firebase’s Chrome setup guide
        </a>
      </section>
    </>
  );
}
