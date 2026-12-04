import { useEffect, useMemo, useState } from "react";
import {
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import {
  BarChart3,
  BookOpen,
  Building2,
  Check,
  Database,
  FileStack,
  FlaskConical,
  HardDrive,
  LayoutDashboard,
  Menu,
  PanelLeft,
  Settings2,
  ShieldCheck,
  Store,
  X,
} from "lucide-react";
import { createStore, db, snapshot } from "./data/db";
import { demoData, enterDemo } from "./data/demo";
import { currency, messageOf } from "./domain/model";
import {
  Context,
  Dialog,
  Empty,
  ErrorText,
  Field,
  Toast,
  useAction,
  values,
} from "./ui/common";
import { Analytics, CaseList, Dashboard } from "./ui/Dashboard";
import { CaseDetail } from "./ui/CaseDetail";
import { CaseForm } from "./ui/CaseForm";
import { SupplierDetail, Suppliers } from "./ui/Suppliers";
import { About, Settings } from "./ui/Settings";
import { Welcome } from "./ui/Welcome";
import { useAccount } from "./ui/useAccount";
import { accountData } from "./data/account";
import { localAccess } from "./data/workspace-access";
const navItems = [
  ["/dashboard", "Overview", LayoutDashboard],
  ["/cases", "Claims", FileStack],
  ["/suppliers", "Suppliers", Building2],
  ["/analytics", "Analytics", BarChart3],
  ["/settings", "Settings", Settings2],
  ["/about", "How it works", BookOpen],
] as const;
export default function App() {
  const nav = useNavigate(),
    loc = useLocation(),
    previewData = useMemo(demoData, []),
    a = useAction(),
    [setup, setSetup] = useState(false),
    [menu, setMenu] = useState(false),
    [toast, setToast] = useState(""),
    [online, setOnline] = useState(navigator.onLine),
    [target, setTarget] = useState(""),
    [importing, setImporting] = useState(false);
  const account = useAccount();
  const localStores = useLiveQuery(() => db.stores.toArray(), []) ?? [];
  const [importId, setImportId] = useState("");
  const candidate = localStores.find((store) => store.id === importId);
  const state = useLiveQuery(async () => {
    try {
      const key = await db.settings.get("active"),
        store = key ? await db.stores.get(key.value) : undefined;
      return {
        data: store
          ? await db.transaction(
              "r",
              [db.suppliers, db.policies, db.claims, db.evidence, db.events],
              () => snapshot(store),
            )
          : null,
        error: "",
      };
    } catch (e) {
      return { data: null, error: messageOf(e) };
    }
  }, []);
  const activeData = account.active
    ? account.row && accountData(account.row)
    : state?.data;
  const preview = !activeData,
    d = activeData ?? previewData,
    deep =
      loc.pathname !== "/" &&
      loc.pathname !== "/dashboard" &&
      loc.pathname !== "/about";
  const welcome =
    loc.pathname === "/welcome" ||
    (loc.pathname === "/" && preview && !account.active && !state?.error);
  useEffect(() => {
    const f = () => setOnline(navigator.onLine);
    window.addEventListener("online", f);
    window.addEventListener("offline", f);
    return () => {
      window.removeEventListener("online", f);
      window.removeEventListener("offline", f);
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    setMenu(false);
    window.scrollTo(0, 0);
  }, [loc.pathname]);
  useEffect(() => {
    document.title = welcome
      ? "ClaimPilot AI · Supplier warranty claims"
      : (navItems.find(([path]) => loc.pathname.startsWith(path))?.[1] ||
          "Overview") + " · ClaimPilot AI";
  }, [loc.pathname, welcome]);
  const start = async (path: string) => {
    await a.run(async () => {
      await enterDemo();
      account.setMode(false);
      setTarget("");
      nav(path);
    });
  };
  const current =
    navItems.find(([path]) => loc.pathname.startsWith(path))?.[1] || "Overview";
  const links = (startAt: number, end: number) =>
    navItems.slice(startAt, end).map(([path, name, Icon]) => (
      <NavLink
        key={path}
        to={path}
        className={({ isActive }) =>
          isActive || (path === "/dashboard" && loc.pathname === "/")
            ? "navitem active"
            : "navitem"
        }
        onClick={(e) => {
          if (preview && path !== "/dashboard" && path !== "/about") {
            e.preventDefault();
            setTarget(path);
            setMenu(false);
          }
        }}
      >
        <Icon size={19} />
        {name}
      </NavLink>
    ));
  return (
    <Context.Provider
      value={{
        data: d,
        preview,
        start,
        notify: setToast,
        access: (account.active && account.access) || localAccess,
        accountRow: account.active ? account.row : undefined,
      }}
    >
      <a className="skip" href="#main">
        Skip to content
      </a>
      {welcome ? (
        <Welcome
          demo={() => void start("/dashboard")}
          openClaim={() => void start("/cases/case-1042")}
          setup={() => setSetup(true)}
          account={
            account.enabled
              ? () => {
                  if (account.owner) {
                    account.setMode(true);
                    nav("/dashboard");
                  } else {
                    void a.run(account.signIn);
                  }
                }
              : undefined
          }
          accountLabel={account.owner ? "Open account" : "Continue with Google"}
          accountLoading={account.loading}
          busy={a.busy}
          error={a.error}
        />
      ) : (
        <div className="app">
          {menu && (
            <button
              className="scrim"
              aria-label="Close navigation"
              onClick={() => setMenu(false)}
            />
          )}
          <aside className={menu ? "sidebar shown" : "sidebar"}>
            <div className="brand">
              <Link
                className="brand-home"
                to="/welcome"
                aria-label="ClaimPilot AI home"
              >
                <img src="/mark.svg" width="37" height="37" alt="" />
                <b>
                  ClaimPilot <em>AI</em>
                </b>
              </Link>
              <button
                className="mobile iconbtn"
                aria-label="Close menu"
                onClick={() => setMenu(false)}
              >
                <X />
              </button>
            </div>
            <div className="navgroup">
              <span className="navlabel">WORKSPACE</span>
              {links(0, 4)}
            </div>
            <div className="navgroup">
              <span className="navlabel">PREFERENCES</span>
              {links(4, 6)}
            </div>
            <div className="navbottom">
              <div className="storage">
                <ShieldCheck size={19} />
                <div>
                  <b>
                    {account.active ? "Account storage" : "Local-first storage"}
                  </b>
                  <small>
                    {account.active
                      ? "Private synced workspace"
                      : "Private browser workspace"}
                  </small>
                </div>
              </div>
              <button
                className="identity"
                onClick={() => (preview ? setSetup(true) : nav("/settings"))}
              >
                <span className="avatar">
                  {d.store.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join("")}
                </span>
                <span>
                  <b>{d.store.name}</b>
                  <small>
                    {preview
                      ? "Sample store preview"
                      : d.store.isDemo
                        ? "Sample workspace"
                        : account.active
                          ? "Synced retailer"
                          : "Local retailer"}
                  </small>
                </span>
              </button>
            </div>
          </aside>
          <div className="maincol">
            <header className="topbar">
              <div>
                <button
                  className="mobile iconbtn"
                  aria-label="Open navigation"
                  onClick={() => setMenu(true)}
                >
                  <Menu />
                </button>
                <PanelLeft size={18} className="desktop" />
                <span className="desktop">Workspace</span>
                <span className="slash">/</span>
                <b>{current}</b>
              </div>
              <div>
                {d.store.isDemo && !account.active && (
                  <span className="samplebadge">
                    <FlaskConical size={14} />
                    Sample data
                  </span>
                )}
                <span className="localbadge">
                  <i />
                  {online
                    ? account.active
                      ? "Account workspace"
                      : "Local workspace"
                    : "Offline"}
                </span>
                {account.enabled && !account.owner && (
                  <button
                    disabled={a.busy || account.loading}
                    onClick={() => a.run(account.signIn)}
                  >
                    Continue with Google
                  </button>
                )}
                {account.owner && (
                  <button onClick={() => nav("/settings")}>Account</button>
                )}
              </div>
            </header>
            <main id="main" tabIndex={-1}>
              {!online && (
                <div className="notice">
                  <HardDrive size={16} />{" "}
                  {account.active
                    ? "Offline · reconnect to save to your account."
                    : "Offline · loaded local records remain available."}
                </div>
              )}
              {!account.active && state?.error && (
                <div className="error" role="alert">
                  <Database />
                  Browser storage unavailable. Read-only sample preview.{" "}
                  {state.error}
                </div>
              )}
              <ErrorText text={a.error} />
              {account.active && <ErrorText text={account.error} />}
              {account.active && account.notice && (
                <p role="status" className="notice">
                  {account.notice}
                </p>
              )}
              {account.active && preview ? (
                <section className="panel pad">
                  <h1>
                    {account.loading
                      ? "Opening your account…"
                      : "Your account workspace"}
                  </h1>
                  {!account.loading && (
                    <>
                      <p>
                        Use the same Google account to open saved claims and
                        evidence on another device.
                      </p>
                      <div className="actions">
                        {account.error ? (
                          <button onClick={() => void account.refresh()}>
                            Retry loading
                          </button>
                        ) : (
                          <button
                            className="primary"
                            onClick={() => setSetup(true)}
                          >
                            Create account workspace
                          </button>
                        )}
                        {localStores.some((store) => !store.isDemo) && (
                          <button onClick={() => setImporting(true)}>
                            Import a browser workspace
                          </button>
                        )}
                        <button onClick={() => account.setMode(false)}>
                          Use browser workspace
                        </button>
                        <button
                          disabled={a.busy}
                          onClick={() => a.run(account.signOut)}
                        >
                          Sign out
                        </button>
                      </div>
                    </>
                  )}
                </section>
              ) : !state && !account.active ? (
                <p role="status">Opening local workspace…</p>
              ) : preview && deep ? (
                <section className="panel pad">
                  <h1>Open a workspace</h1>
                  <p>
                    Choose the fictional TechZone store or create your own local
                    store.
                  </p>
                  <div className="actions">
                    <button
                      className="primary"
                      disabled={a.busy}
                      onClick={() => start(loc.pathname + loc.search)}
                    >
                      Explore sample store
                    </button>
                    <button onClick={() => setSetup(true)}>
                      Set up my store
                    </button>
                  </div>
                </section>
              ) : (
                <Routes
                  key={
                    (account.active ? account.owner : "browser") +
                    "/" +
                    d.store.id
                  }
                >
                  <Route
                    path="/"
                    element={<Dashboard setup={() => setSetup(true)} />}
                  />
                  <Route
                    path="/dashboard"
                    element={<Dashboard setup={() => setSetup(true)} />}
                  />
                  <Route
                    path="/cases"
                    element={<CaseList key={loc.search} />}
                  />
                  <Route path="/cases/new" element={<CaseForm />} />
                  <Route path="/cases/:id" element={<CaseDetail />} />
                  <Route path="/suppliers" element={<Suppliers />} />
                  <Route path="/suppliers/:id" element={<SupplierDetail />} />
                  <Route path="/analytics" element={<Analytics />} />
                  <Route
                    path="/settings"
                    element={
                      <Settings
                        setup={() => setSetup(true)}
                        account={account}
                        openImport={
                          localStores.some((store) => !store.isDemo)
                            ? () => setImporting(true)
                            : undefined
                        }
                      />
                    }
                  />
                  <Route path="/about" element={<About />} />
                  <Route
                    path="*"
                    element={
                      <Empty title="Page not found">
                        <button onClick={() => nav("/dashboard")}>
                          Workspace overview
                        </button>
                      </Empty>
                    }
                  />
                </Routes>
              )}
            </main>
            <footer>
              <ShieldCheck size={14} /> ClaimPilot AI{" "}
              <span>Supplier claims workspace</span>
              <a href="/privacy.html">Privacy Policy</a>
              <a href="/terms.html">Terms of Service</a>
            </footer>
          </div>
        </div>
      )}
      {target && (
        <Dialog title="Open a local workspace" close={() => setTarget("")}>
          <p>
            Explore this view with the fictional TechZone store, or create an
            empty store for your own records.
          </p>
          <div className="actions">
            <button
              className="primary"
              disabled={a.busy}
              onClick={() => start(target)}
            >
              <Store />
              Explore sample store
            </button>
            <button
              onClick={() => {
                setTarget("");
                setSetup(true);
              }}
            >
              Set up my store
            </button>
          </div>
          <ErrorText text={a.error} />
        </Dialog>
      )}
      {setup && (
        <Dialog title="Set up your store" close={() => setSetup(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = values(e.currentTarget);
              void a.run(async () => {
                if (account.active)
                  await account.create(v.name, currency.parse(v.currency));
                else await createStore(v.name, currency.parse(v.currency));
                setSetup(false);
                nav("/dashboard");
                setToast(
                  account.active
                    ? "Workspace saved to your account"
                    : "Local workspace created",
                );
              });
            }}
          >
            <Field label="Store name">
              <input autoFocus name="name" required maxLength={160} />
            </Field>
            <Field label="Default currency">
              <select name="currency">
                {currency.options.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </Field>
            <p>
              {account.active
                ? "Claims and evidence are saved to your account and available on your other devices."
                : "Private to this browser profile."}
            </p>
            <ErrorText text={a.error} />
            <button className="primary" disabled={a.busy}>
              <Check />
              Create workspace
            </button>
          </form>
        </Dialog>
      )}
      {importing && (
        <Dialog
          title="Copy a workspace to your account"
          close={() => !a.busy && setImporting(false)}
        >
          <p>
            Claim records, history, invoices and photos from the selected
            browser workspace will be copied to your private account. The
            browser copy remains available.
          </p>
          <Field label="Browser workspace to copy">
            <select
              value={importId}
              onChange={(event) => setImportId(event.target.value)}
            >
              <option value="">Choose a workspace</option>
              {localStores
                .filter((store) => !store.isDemo)
                .map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
            </select>
          </Field>
          <ErrorText text={a.error} />
          <button
            className="primary"
            disabled={!candidate || a.busy}
            onClick={() =>
              a.run(async () => {
                if (!candidate) return;
                await account.importLocal(candidate);
                setImporting(false);
                nav("/dashboard");
                setToast(
                  "Workspace and original evidence saved to your account",
                );
              })
            }
          >
            {a.busy ? "Copying records and files…" : "Copy to my account"}
          </button>
        </Dialog>
      )}
      <Toast text={toast} />
    </Context.Provider>
  );
}
