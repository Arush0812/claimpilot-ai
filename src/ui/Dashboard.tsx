import { useState } from "react";
import {
  Archive,
  AudioLines,
  Box,
  Building2,
  CalendarClock,
  Check,
  ChevronRight,
  ClipboardCheck,
  FileStack,
  FolderOpen,
  Headphones,
  Keyboard,
  Mouse,
  PackageCheck,
  Plus,
  ReceiptText,
  ScanLine,
  ShieldCheck,
  Store,
  Wallet,
  Webcam,
  type LucideIcon,
} from "lucide-react";
import { analytics, closed, readiness } from "../domain/rules";
import {
  displayDate,
  formatMoney,
  labels,
  stateNames,
  type Claim,
} from "../domain/model";
import { Badge, Empty, Head, useGo, useWorkspace } from "./common";
export function ProductIcon({ name }: { name: string }) {
  const Icon = /keyboard/i.test(name)
    ? Keyboard
    : /head(phones|set)/i.test(name)
      ? Headphones
      : /mouse/i.test(name)
        ? Mouse
        : /webcam/i.test(name)
          ? Webcam
          : /cable/i.test(name)
            ? AudioLines
            : Box;
  return (
    <span className="producticon">
      <Icon size={21} />
    </span>
  );
}
export function PacketArt() {
  return (
    <div className="packetart" aria-hidden="true">
      <div className="orbit o1" />
      <div className="orbit o2" />
      <div className="artline" />
      <div className="paperback" />
      <div className="paper">
        <div className="papersup">
          <ShieldCheck size={19} />
          <b>CLAIMPILOT</b>
        </div>
        <div className="papertitle">Claim packet</div>
        <div className="inkline" />
        <div className="inkline short" />
        <div className="paperrow">
          <Check /> Invoice record
        </div>
        <div className="paperrow">
          <Check /> Evidence manifest
        </div>
        <div className="barcode" />
      </div>
      <div className="artseal">
        <ShieldCheck size={30} />
      </div>
      <span className="cross c1">+</span>
      <span className="cross c2">+</span>
    </div>
  );
}
export function Stat({
  name,
  value,
  detail,
  Icon,
  tone,
  click,
}: {
  name: string;
  value: string | number;
  detail: string;
  Icon: LucideIcon;
  tone: string;
  click?: () => void;
}) {
  const Tag = click ? "button" : "div";
  return (
    <Tag className={"stat " + tone} onClick={click}>
      <div className="statlabel">
        <span className="statglyph">
          <Icon size={18} />
        </span>
        {name}
      </div>
      <strong>{value}</strong>
      <span className="statdetail">{detail}</span>
    </Tag>
  );
}
export function Dashboard({ setup }: { setup: () => void }) {
  const { data: d, preview } = useWorkspace(),
    go = useGo(),
    [scope, setScope] = useState("All open");
  const a = analytics(d.claims, d.events),
    needs = d.claims.filter((c) => c.status === "needs_evidence"),
    awaiting = d.claims.filter((c) =>
      ["submitted", "awaiting_supplier"].includes(c.status),
    ),
    credit =
      Object.entries(a.received)
        .map(([k, v]) => formatMoney(v, k))
        .join(" / ") || formatMoney(0, d.store.currency);
  const rows = (
    scope === "Evidence" ? needs : scope === "Follow-ups" ? a.followups : a.open
  )
    .slice()
    .sort(
      (x, y) =>
        Number(y.id === "case-1042") - Number(x.id === "case-1042") ||
        y.updatedAt.localeCompare(x.updatedAt),
    )
    .slice(0, 4);
  const pipeline = [
    {
      name: "Intake & evidence",
      count: d.claims.filter((c) =>
        ["draft", "needs_evidence", "ready"].includes(c.status),
      ).length,
      color: "teal",
    },
    {
      name: "With supplier",
      count:
        awaiting.length +
        d.claims.filter((c) =>
          ["needs_more_info", "approved_pending_fulfillment"].includes(
            c.status,
          ),
        ).length,
      color: "blue",
    },
    {
      name: "Resolved",
      count: d.claims.filter((c) => c.status === "resolved").length,
      color: "green",
    },
    {
      name: "Closed without credit",
      count: d.claims.filter((c) =>
        ["rejected", "withdrawn"].includes(c.status),
      ).length,
      color: "slate",
    },
  ];
  return (
    <>
      <Head
        title="Workspace overview"
        desc={
          preview
            ? "A preview of the TechZone Electronics sample store."
            : "Your claims, evidence and supplier follow-ups in one place."
        }
      >
        {!preview && (
          <button className="primary" onClick={() => go("/cases/new")}>
            <Plus />
            New claim
          </button>
        )}
      </Head>
      <section className="hero">
        <div className="herocopy">
          <span className="herokicker">
            <ShieldCheck size={15} />{" "}
            {preview ? "LOCAL-FIRST CLAIMS WORKSPACE" : "CLAIM OPERATIONS"}
          </span>
          <h2>{preview ? "Put every claim in order." : "Your claim desk"}</h2>
          <p>
            {preview
              ? "Capture returns, check supplier requirements and track every credit through to fulfillment."
              : a.open.length +
                " open claims across " +
                d.suppliers.length +
                " suppliers. Review missing evidence and keep your next follow-up in sight."}
          </p>
          <div className="actions">
            {preview ? (
              <>
                <button className="mint" onClick={() => go("/dashboard")}>
                  <Store />
                  Explore sample store
                </button>
                <button className="ghostlight" onClick={setup}>
                  Set up my store
                </button>
              </>
            ) : (
              <button className="mint" onClick={() => go("/cases?filter=open")}>
                <FolderOpen />
                Review open claims
              </button>
            )}
          </div>
        </div>
        <PacketArt />
      </section>
      <div className="sectiontitle">
        <h2>Claim snapshot</h2>
        <span className="muted">
          {preview || d.store.isDemo ? "Sample data · " : ""}All time
        </span>
      </div>
      <div className="stats">
        <Stat
          name="Open claims"
          value={a.open.length}
          detail="Active in your workspace"
          Icon={FileStack}
          tone="teal"
          click={() => go("/cases?filter=open")}
        />
        <Stat
          name="Needs evidence"
          value={needs.length}
          detail="Awaiting documentation"
          Icon={ScanLine}
          tone="amber"
          click={() => go("/cases?filter=needs_evidence")}
        />
        <Stat
          name="With supplier"
          value={awaiting.length}
          detail="Submitted or awaiting reply"
          Icon={Building2}
          tone="blue"
          click={() => go("/cases?filter=with_supplier")}
        />
        <Stat
          name="Confirmed credit"
          value={credit}
          detail="Fulfilled supplier credit"
          Icon={Wallet}
          tone="green"
          click={() => go("/analytics")}
        />
      </div>
      <div className="boardgrid">
        <section className="panel queue">
          <div className="panelhead">
            <div>
              <h2>Attention queue</h2>
              <p>Open cases and follow-ups</p>
            </div>
            <button
              className="textbtn"
              onClick={() => go("/cases?filter=open")}
            >
              View claims <ChevronRight size={16} />
            </button>
          </div>
          <div className="pills">
            {["All open", "Evidence", "Follow-ups"].map((o) => (
              <button
                key={o}
                aria-pressed={scope === o}
                onClick={() => setScope(o)}
              >
                {o}
                {o === "Follow-ups" ? " (" + a.followups.length + ")" : ""}
              </button>
            ))}
          </div>
          <div className="listlabel">
            <span>PRODUCT / CASE</span>
            <span>WORKFLOW</span>
          </div>
          {rows.length ? (
            rows.map((c) => (
              <button
                key={c.id}
                className="queuerow"
                onClick={() => go("/cases/" + c.id)}
              >
                <ProductIcon name={c.productName} />
                <span className="rowmain">
                  <b>{c.productName}</b>
                  <small>
                    {c.caseNumber} ·{" "}
                    {d.suppliers.find((s) => s.id === c.supplierId)?.name}
                  </small>
                  {scope === "Follow-ups" && (
                    <small>Due {displayDate(c.followUpDueDate)}</small>
                  )}
                </span>
                <Badge status={c.status} />
                <ChevronRight size={16} />
              </button>
            ))
          ) : (
            <Empty title="Queue is clear" />
          )}
        </section>
        <section className="panel pipeline">
          <div className="panelhead">
            <div>
              <h2>Recovery pipeline</h2>
              <p>Cases by workflow stage</p>
            </div>
            <Archive size={19} />
          </div>
          <div className="stackbar" aria-hidden="true">
            {pipeline
              .filter((p) => p.count)
              .map((p) => (
                <i className={p.color} key={p.name} style={{ flex: p.count }} />
              ))}
          </div>
          {pipeline.map((p) => (
            <div className="legend" key={p.name}>
              <i className={p.color} />
              <span>{p.name}</span>
              <b>{p.count}</b>
            </div>
          ))}
          <div className="estimate">
            <span>Open potential estimate</span>
            <strong>
              {Object.entries(a.potential)
                .map(([k, v]) => formatMoney(v, k))
                .join(" / ") || "—"}
            </strong>
          </div>
        </section>
      </div>
      <section className="panel">
        <div className="panelhead">
          <h2>Recent activity</h2>
          <CalendarClock size={20} />
        </div>
        {d.events
          .slice()
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, 3)
          .map((e) => (
            <div className="activity" key={e.id}>
              <ClipboardCheck size={17} />
              <span>{e.notes}</span>
              <small>{displayDate(e.date)}</small>
            </div>
          ))}
        {!d.events.length && <Empty title="No activity yet" />}
      </section>
    </>
  );
}
export function Analytics() {
  const { data: d } = useWorkspace(),
    a = analytics(d.claims, d.events);
  return (
    <>
      <Head
        title="Recovery analytics"
        desc="Actual supplier outcomes and estimates, grouped by currency."
      />
      <div className="stats">
        <Stat
          name="Claims opened"
          value={d.claims.length}
          detail={a.open.length + " currently open"}
          Icon={FileStack}
          tone="teal"
        />
        <Stat
          name="Externally submitted"
          value={a.submitted}
          detail={a.approved + " approvals recorded"}
          Icon={ReceiptText}
          tone="blue"
        />
        <Stat
          name="Resolved claims"
          value={d.claims.filter((c) => c.status === "resolved").length}
          detail={
            d.claims.filter((c) => c.status === "rejected").length + " rejected"
          }
          Icon={ClipboardCheck}
          tone="green"
        />
        <Stat
          name="Replacement units"
          value={a.replacements}
          detail="Confirmed stock received"
          Icon={PackageCheck}
          tone="amber"
        />
      </div>
      <div className="twocol">
        <section className="panel pad">
          <h2>Credit ledger</h2>
          {[
            ...new Set([
              d.store.currency,
              ...Object.keys(a.received),
              ...Object.keys(a.potential),
            ]),
          ].map((code) => (
            <div className="ledger" key={code}>
              <h3>{code}</h3>
              <div>
                Confirmed credit{" "}
                <b>{formatMoney(a.received[code] ?? 0, code)}</b>
              </div>
              <div>
                Open potential estimate{" "}
                <b>{formatMoney(a.potential[code] ?? null, code)}</b>
              </div>
            </div>
          ))}
          <small>{a.unknown} open claims without a recorded estimate.</small>
        </section>
        <section className="panel pad">
          <h2>Status distribution</h2>
          {a.distribution.map((s) => (
            <div className="chartrow" key={s.state}>
              <span>{s.name}</span>
              <i
                style={{
                  width: (s.count / Math.max(d.claims.length, 1)) * 40 + "%",
                }}
              />
              <b>{s.count}</b>
            </div>
          ))}
          {!d.claims.length && <Empty title="No claims yet" />}
        </section>
      </div>
      <section className="panel pad">
        <h2>Supplier activity</h2>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Cases</th>
                <th>Open</th>
                <th>Follow-ups due</th>
              </tr>
            </thead>
            <tbody>
              {d.suppliers.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>
                    {d.claims.filter((c) => c.supplierId === s.id).length}
                  </td>
                  <td>{a.open.filter((c) => c.supplierId === s.id).length}</td>
                  <td>
                    {a.followups.filter((c) => c.supplierId === s.id).length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
export function matchesFilter(c: Claim, filter: string) {
  if (filter === "open") return !closed(c.status);
  if (filter === "with_supplier")
    return ["submitted", "awaiting_supplier"].includes(c.status);
  return !filter || filter === c.status;
}
export function CaseList() {
  const { data: d } = useWorkspace(),
    go = useGo();
  const [search, setSearch] = useState(""),
    [status, setStatus] = useState(
      new URLSearchParams(location.search).get("filter") || "",
    ),
    [supplier, ss] = useState(""),
    [sort, order] = useState("updated");
  const rows = d.claims
    .filter(
      (c) =>
        matchesFilter(c, status) &&
        (!supplier || supplier === c.supplierId) &&
        [
          c.productName,
          c.serialNumber,
          c.caseNumber,
          d.suppliers.find((s) => s.id === c.supplierId)?.name,
        ]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "value"
        ? (b.useCostEstimate ? (b.supplierCostMinor ?? -1) : -1) -
          (a.useCostEstimate ? (a.supplierCostMinor ?? -1) : -1)
        : sort === "created"
          ? b.createdAt.localeCompare(a.createdAt)
          : b.updatedAt.localeCompare(a.updatedAt),
    );
  return (
    <>
      <Head
        title="Claims"
        desc="Search case records and review the next step for each return."
      >
        <button className="primary" onClick={() => go("/cases/new")}>
          <Plus />
          New claim
        </button>
      </Head>
      <section className="panel pad">
        <div className="filters">
          <input
            type="search"
            aria-label="Search claims"
            placeholder="Search product, case or serial…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Workflow filter"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="open">All open</option>
            <option value="with_supplier">With supplier</option>
            {Object.entries(stateNames).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            aria-label="Supplier filter"
            value={supplier}
            onChange={(e) => ss(e.target.value)}
          >
            <option value="">All suppliers</option>
            {d.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort cases"
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            <option value="updated">Recently updated</option>
            <option value="created">Newest first</option>
            <option value="value">Potential value</option>
          </select>
        </div>
        {rows.length ? (
          <div className="claimlist">
            {rows.map((c) => (
              <button
                key={c.id}
                className="claimrow"
                onClick={() => go("/cases/" + c.id)}
              >
                <ProductIcon name={c.productName} />
                <span className="rowmain">
                  <b>{c.productName}</b>
                  <small>
                    {c.caseNumber} ·{" "}
                    {d.suppliers.find((s) => s.id === c.supplierId)?.name}
                  </small>
                  <small>
                    {
                      labels[
                        readiness(
                          c,
                          d.policies.find((p) => p.id === c.policyVersionId),
                          d.files,
                        ).state
                      ]
                    }{" "}
                    · {displayDate(c.customerReturnDate)}
                  </small>
                </span>
                <Badge status={c.status} />
                <strong>
                  {formatMoney(
                    c.useCostEstimate ? c.supplierCostMinor : null,
                    c.currency,
                  )}
                </strong>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        ) : (
          <Empty title="No matching claims">
            <p>Adjust your filters or open a new claim.</p>
          </Empty>
        )}
      </section>
    </>
  );
}
