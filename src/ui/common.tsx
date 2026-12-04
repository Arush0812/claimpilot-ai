import {
  cloneElement,
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { AlertCircle, Check, FolderOpen, X } from "lucide-react";
import { type Data } from "../data/db";
import type { WorkspaceAccess } from "../data/workspace-access";
import type { AccountRow } from "../data/account";
import { messageOf, stateNames, type Status } from "../domain/model";
import { useNavigate } from "react-router-dom";
export const Context = createContext<{
  data: Data;
  preview: boolean;
  start: (path: string) => Promise<void>;
  notify: (message: string) => void;
  access: WorkspaceAccess;
  accountRow?: AccountRow;
}>({} as never);
export const useWorkspace = () => useContext(Context);
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  async function run(fn: () => Promise<unknown>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return { busy, error, run, setError };
}
export function ErrorText({ text }: { text: string }) {
  return text ? (
    <div className="error" role="alert">
      <AlertCircle size={18} />
      {text}
    </div>
  ) : null;
}
export function Dialog({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!,
      previous = document.activeElement as HTMLElement;
    el.showModal();
    return () => {
      el.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={title}
    >
      <div className="panelhead">
        <h2>{title}</h2>
        <button
          type="button"
          className="iconbtn"
          aria-label="Close dialog"
          onClick={close}
        >
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children as ReactElement<{ id: string }>, { id })}
    </div>
  );
}
export function Badge({ status }: { status: Status }) {
  return (
    <span className={"badge " + status}>
      <i />
      {stateNames[status]}
    </span>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <FolderOpen />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Head({
  title,
  desc,
  children,
}: {
  title: string;
  desc?: string;
  children?: ReactNode;
}) {
  return (
    <div className="pagehead">
      <div>
        <h1>{title}</h1>
        {desc && <p>{desc}</p>}
      </div>
      {children}
    </div>
  );
}
export function useGo() {
  const { preview, start } = useWorkspace(),
    nav = useNavigate();
  return (url: string) => {
    if (preview) void start(url);
    else nav(url);
  };
}
export function Toast({ text }: { text: string }) {
  return text ? (
    <div className="toast" role="status">
      <Check size={18} />
      {text}
    </div>
  ) : null;
}
export const values = (f: HTMLFormElement) =>
  Object.fromEntries(new FormData(f).entries()) as Record<string, string>;
