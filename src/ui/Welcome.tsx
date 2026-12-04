import { useState } from "react";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleDashed,
  ClipboardCheck,
  Cloud,
  FileCheck2,
  FileText,
  Github,
  ImagePlus,
  Keyboard,
  LaptopMinimal,
  LockKeyhole,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { samplePhoto } from "../data/demo";
import { ErrorText } from "./common";
import "./welcome.css";

const workflow = [
  {
    icon: ScanLine,
    title: "Gather the evidence",
    description:
      "Log a return and attach the invoice and photos. The checklist shows what the supplier still needs.",
  },
  {
    icon: FileCheck2,
    title: "Prepare the packet",
    description:
      "Review the details and export a draft PDF with a cover letter and a list of original attachments.",
  },
  {
    icon: Wallet,
    title: "Track the outcome",
    description:
      "Record supplier replies and follow-ups. Count a credit only after you receive it.",
  },
];

const views = ["Evidence", "AI review", "Claim packet"] as const;
type View = (typeof views)[number];

function ClaimPreview({
  openClaim,
  busy,
}: {
  openClaim: () => void;
  busy: boolean;
}) {
  const [view, setView] = useState<View>("Evidence");
  const [photo, setPhoto] = useState(false);
  const evidence = [
    {
      name: "Product serial",
      detail: "KB-20482",
      complete: true,
      icon: ScanLine,
    },
    {
      name: "Supplier invoice",
      detail: "INV-AST-0121",
      complete: true,
      icon: FileText,
    },
    {
      name: "Defect description",
      detail: "Several keys do not respond",
      complete: true,
      icon: ClipboardCheck,
    },
    {
      name: "Defect photo",
      detail: photo ? "Sample image attached" : "Attachment needed",
      complete: photo,
      icon: ImagePlus,
    },
  ];
  const completedEvidence = evidence.filter((item) => item.complete).length;

  return (
    <section
      className="welcome-console"
      aria-label="Interactive sample claim preview"
    >
      <div className="console-bar">
        <span className="console-mark">
          <Keyboard aria-hidden="true" />
        </span>
        <div>
          <strong>Keyboard K200</strong>
          <p>Aster Distribution · CP-2026-1042</p>
        </div>
        <span className="console-demo">Sample claim</span>
      </div>
      <div className="console-tabs" role="group" aria-label="Preview views">
        {views.map((label) => (
          <button
            key={label}
            type="button"
            aria-pressed={view === label}
            onClick={() => setView(label)}
          >
            {label}
          </button>
        ))}
      </div>
      {view === "Evidence" && (
        <div className="console-body">
          <div className="console-progress" aria-live="polite">
            <strong>Supplier checklist</strong>
            <span>
              {completedEvidence} of {evidence.length} ready
            </span>
            <div className="console-track" aria-hidden="true">
              <div
                style={{
                  width: `${(completedEvidence / evidence.length) * 100}%`,
                }}
              />
            </div>
          </div>
          <ul className="console-rows">
            {evidence.map(({ name, detail, complete, icon: Icon }) => (
              <li key={name}>
                <span className="console-file">
                  {name === "Defect photo" && photo ? (
                    <img src={samplePhoto} alt="" />
                  ) : (
                    <Icon aria-hidden="true" />
                  )}
                </span>
                <div>
                  <b>{name}</b>
                  <p>{detail}</p>
                </div>
                <span
                  className={
                    complete ? "console-status done" : "console-status pending"
                  }
                >
                  {complete ? (
                    <Check aria-label="Complete" />
                  ) : (
                    <CircleDashed aria-label="Missing" />
                  )}
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="console-action"
            onClick={() => setPhoto(!photo)}
          >
            {photo ? "Reset sample photo" : "Try adding a sample photo"}
            {photo ? (
              <Check aria-hidden="true" />
            ) : (
              <ImagePlus aria-hidden="true" />
            )}
          </button>
        </div>
      )}
      {view === "AI review" && (
        <div className="console-body console-detail">
          <span className="console-file">
            <Sparkles aria-hidden="true" />
          </span>
          <h2>Review extracted details</h2>
          <p>
            Compare suggested fields with the original return note before you
            apply them.
          </p>
          <blockquote>
            “Several keys no longer respond. Serial KB-20482.”
          </blockquote>
          <button
            type="button"
            className="console-action"
            onClick={openClaim}
            disabled={busy}
          >
            Open sample claim <ArrowRight aria-hidden="true" />
          </button>
        </div>
      )}
      {view === "Claim packet" && (
        <div className="console-body console-detail">
          <span className="console-file">
            <ClipboardCheck aria-hidden="true" />
          </span>
          <h2>Draft claim packet</h2>
          <p>
            The export includes the cover letter, claim details and an evidence
            manifest.
          </p>
          <div className="console-paper">
            <FileText aria-hidden="true" />
            <span>CP-2026-1042.pdf</span>
            <ArrowDownToLine aria-hidden="true" />
          </div>
          <button
            type="button"
            className="console-action"
            onClick={openClaim}
            disabled={busy}
          >
            Open sample claim <ArrowRight aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}

export function Welcome({
  demo,
  openClaim,
  setup,
  account,
  accountLabel,
  accountLoading,
  busy,
  error,
}: {
  demo: () => void;
  openClaim: () => void;
  setup: () => void;
  account?: () => void;
  accountLabel: string;
  accountLoading: boolean;
  busy: boolean;
  error: string;
}) {
  return (
    <div className="welcome">
      <header className="welcome-nav welcome-width">
        <a
          className="welcome-brand"
          href="/welcome"
          aria-label="ClaimPilot AI home"
        >
          <img src="/mark.svg" width="36" height="36" alt="" />
          <span>
            ClaimPilot <b>AI</b>
          </span>
        </a>
        <nav aria-label="Product">
          <a className="welcome-navlink" href="#workflow">
            Workflow
          </a>
          <a className="welcome-navlink" href="#privacy-ai">
            Data &amp; AI
          </a>
          {account && (
            <button
              className="welcome-signin"
              onClick={account}
              disabled={busy || accountLoading}
            >
              {accountLabel}
              <ArrowUpRight aria-hidden="true" />
            </button>
          )}
        </nav>
      </header>
      <main id="main" tabIndex={-1}>
        <div className="welcome-hero-bg">
          <section className="welcome-hero welcome-width">
            <div className="welcome-intro">
              <p className="welcome-kicker">
                <span />
                For electronics retailers
              </p>
              <h1>
                From store return
                <br className="welcome-desktop-break" /> to{" "}
                <em>supplier claim.</em>
              </h1>
              <p className="welcome-lede">
                Turn scattered invoices, defect photos and return notes into a
                claim packet. Then track what the supplier actually credits.
              </p>
              <div className="welcome-actions">
                <button
                  className="welcome-primary"
                  onClick={demo}
                  disabled={busy}
                >
                  Explore sample store <ArrowRight aria-hidden="true" />
                </button>
                <button
                  className="welcome-secondary"
                  onClick={setup}
                  disabled={busy}
                >
                  Set up my store
                </button>
              </div>
              <p className="welcome-note">
                <LockKeyhole aria-hidden="true" /> The fictional sample opens
                without signing in.
              </p>
              <ErrorText text={error} />
            </div>
            <div className="welcome-visual">
              <ClaimPreview openClaim={openClaim} busy={busy} />
            </div>
          </section>
        </div>
        <section className="welcome-flow welcome-width" id="workflow">
          <header>
            <h2>From evidence to outcome.</h2>
            <a href="#privacy-ai">
              How your data is handled <ArrowDown aria-hidden="true" />
            </a>
          </header>
          <div className="welcome-steps">
            {workflow.map(({ icon: Icon, title, description }) => (
              <article key={title}>
                <span className="welcome-step-icon">
                  <Icon aria-hidden="true" />
                </span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="welcome-technical welcome-width" id="privacy-ai">
          <div className="welcome-technical-heading">
            <ShieldCheck aria-hidden="true" />
            <h2>Choose where your work is stored and processed.</h2>
          </div>
          <div className="welcome-technical-item">
            <LaptopMinimal aria-hidden="true" />
            <div>
              <h3>Browser or account storage</h3>
              <p>
                Keep records in this browser or sign in with Google to open your
                private workspace and original evidence on another device.
              </p>
            </div>
          </div>
          <div className="welcome-technical-item">
            <Cloud aria-hidden="true" />
            <div>
              <h3>On-device and optional cloud AI</h3>
              <p>
                On supported Chrome devices, Gemini Nano reviews short notes.
                Cloud-capable requests through Firebase AI Logic prompt you to
                review what can be sent.
              </p>
            </div>
          </div>
        </section>
      </main>
      <footer className="welcome-footer welcome-width">
        <a className="welcome-brand" href="/welcome">
          <img src="/mark.svg" width="29" height="29" alt="" />
          <span>
            ClaimPilot <b>AI</b>
          </span>
        </a>
        <a href="https://github.com/DevEnthusiast027/claimpilot-ai">
          <Github aria-hidden="true" /> Source code
        </a>
        <a href="/privacy.html">Privacy Policy</a>
        <a href="/terms.html">Terms of Service</a>
      </footer>
    </div>
  );
}
