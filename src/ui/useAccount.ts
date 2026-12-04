import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  accountAuth,
  accountRepository,
  newAccountStore,
  type AccountRow,
} from "../data/account";
import { messageOf, type Store } from "../domain/model";

export function useAccount() {
  const [owner, setOwner] = useState<string | null>(null);
  const [mode, setMode] = useState(true);
  const [selected, setSelected] = useState("");
  const [result, setResult] = useState<{
    owner: string;
    rows: AccountRow[];
  } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(Boolean(accountAuth));
  const sessionOwner = useRef<string | null>(null);
  const refreshVersion = useRef(0);
  const repository = useMemo(
    () => (owner ? accountRepository(owner) : null),
    [owner],
  );

  useEffect(() => {
    const auth = accountAuth;
    if (!auth) return;
    const { data } = auth.auth.onAuthStateChange((event, session) => {
      const nextOwner = session?.user.id ?? null;
      if (sessionOwner.current !== nextOwner) {
        refreshVersion.current++;
        sessionOwner.current = nextOwner;
        setSelected("");
        setResult(null);
        setError("");
        setNotice("");
        setLoading(Boolean(nextOwner));
      }
      setOwner(nextOwner);
      if (event === "INITIAL_SESSION" && !session) setLoading(false);
      if (event === "SIGNED_OUT") {
        setSelected("");
        setResult(null);
        setError("");
        setNotice("");
        setLoading(false);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      if (!owner || !repository) return;
      const version = ++refreshVersion.current;
      const current = () => !signal?.aborted && version === refreshVersion.current;
      try {
        const rows = await repository.rows();
        if (current()) {
          setResult({ owner, rows });
          setError("");
        }
      } catch (error) {
        if (current()) setError(messageOf(error));
      } finally {
        if (current()) setLoading(false);
      }
    },
    [owner, repository],
  );

  useEffect(() => {
    if (!owner) return;
    const controller = new AbortController();
    const reload = () => void refresh(controller.signal);
    reload();
    window.addEventListener("focus", reload);
    window.addEventListener("online", reload);
    return () => {
      controller.abort();
      window.removeEventListener("focus", reload);
      window.removeEventListener("online", reload);
    };
  }, [owner, refresh]);

  const rows = result?.owner === owner ? (result?.rows ?? []) : [];
  const stores = rows.filter((value) => !value.importing);
  const row =
    stores.find((value) => value.workspace_id === selected) ?? stores[0];
  const update = useCallback((next: AccountRow, warning = "") => {
    if (sessionOwner.current !== next.owner_id) return;
    refreshVersion.current++;
    setLoading(false);
    setResult((current) => {
      if (current?.owner && current.owner !== next.owner_id) return current;
      const newer = current?.rows.find(
        (value) => value.workspace_id === next.workspace_id,
      );
      if (newer && newer.revision > next.revision) return current;
      return {
        owner: next.owner_id,
        rows: [
          next,
          ...(current?.rows ?? []).filter(
            (value) => value.workspace_id !== next.workspace_id,
          ),
        ],
      };
    });
    setNotice(warning);
  }, []);
  const access = useMemo(
    () => (repository && row ? repository.access(row, update) : null),
    [repository, row, update],
  );

  async function signIn() {
    if (!accountAuth)
      throw Error("Google sign-in is unavailable on this build.");
    const { error } = await accountAuth.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin + "/",
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) throw error;
  }
  async function signOut() {
    const result = await accountAuth?.auth.signOut({ scope: "local" });
    if (result?.error) throw result.error;
    setMode(true);
  }
  async function create(name: string, currency: Store["currency"]) {
    if (!repository) throw Error("Sign in to create an account workspace.");
    const next = await repository.create(newAccountStore(name, currency));
    update(next);
    setSelected(next.workspace_id);
  }
  async function importLocal(store: Store) {
    if (!repository) throw Error("Sign in to import a workspace.");
    setMode(true);
    const next = await repository.importLocal(store);
    update(next);
    setSelected(next.workspace_id);
  }
  async function remove() {
    if (!repository || !row) return;
    try {
      await repository.remove(row);
    } finally {
      await refresh();
    }
  }
  return {
    owner,
    enabled: Boolean(accountAuth),
    active: Boolean(owner && mode),
    row,
    stores: stores.map((value) => value.snapshot.store),
    access,
    loading,
    error,
    notice,
    signIn,
    signOut,
    create,
    importLocal,
    remove,
    refresh: () => refresh(),
    setMode,
    setSelected,
  };
}
