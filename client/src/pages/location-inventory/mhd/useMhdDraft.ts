import { useCallback, useEffect, useRef, useState } from "react";
import type { MhdRow } from "./MhdCoverage";
import { setQuantity, checkpoint, commitDraft, listDrafts, newDraft, type Draft } from "./mhdDraftStorage";

function initial(scope: string) {
  try {
    const list = listDrafts(scope);
    return {
      list,
      draft: list[0] ?? newDraft(),
      status: list[0]?.recovery ? "Recovered · Save a copy" : list.length ? "Opened on this browser" : "New draft",
    };
  } catch {
    return { list: [], draft: newDraft(), status: "Cannot read browser storage" };
  }
}

export function useMhdDraft(scope: string) {
  const [state, setState] = useState(() => initial(scope));
  const [tab] = useState(() => crypto.randomUUID());
  const current = useRef(state.draft);
  const dirty = useRef(false);
  const pending = useRef<Promise<boolean> | null>(null);
  const edit = useCallback(
    (next: Draft) => {
      const draft = { ...next, updated: Date.now() };
      current.current = draft;
      dirty.current = true;
      let status = "Unsaved";
      try {
        checkpoint(scope, tab, draft);
      } catch {
        status = "Recovery unavailable · Save now";
      }
      setState((s) => ({ ...s, draft, status }));
    },
    [scope, tab]
  );
  const quantity = useCallback((row: MhdRow, qty: number) => edit(setQuantity(current.current, row, qty)), [edit]);
  function save() {
    if (pending.current) return pending.current;
    const snapshot = current.current;
    setState((s) => ({ ...s, status: "Saving…" }));
    pending.current = commitDraft(scope, tab, snapshot)
      .then(({ saved, conflict }) => {
        dirty.current = current.current !== snapshot;
        const draft = dirty.current ? { ...current.current, id: saved.id, revision: saved.revision } : saved;
        current.current = draft;
        if (dirty.current) checkpoint(scope, tab, draft);
        const list = listDrafts(scope);
        setState({
          draft,
          list,
          status: conflict ? "Changed elsewhere · Saved as copy" : dirty.current ? "Unsaved" : "Saved on this browser",
        });
        return !dirty.current;
      })
      .catch(() => {
        dirty.current = true;
        setState((s) => ({ ...s, status: "Save failed · Retry" }));
        return false;
      })
      .finally(() => {
        pending.current = null;
      });
    return pending.current;
  }
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    const flush = () => {
      if (dirty.current) void latest.current();
    };
    const timer = window.setInterval(flush, 5000);
    const external = (e: StorageEvent) => {
      if (!e.key?.startsWith(scope) || e.key.startsWith(scope + "pending:")) return;
      try {
        const list = listDrafts(scope);
        setState((s) => ({
          ...s,
          list,
          status: e.key === scope + current.current.id ? "Changed elsewhere · Save creates a copy" : s.status,
        }));
      } catch {
        setState((s) => ({ ...s, status: "Cannot read browser storage" }));
      }
    };
    window.addEventListener("storage", external);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("storage", external);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [scope]);
  async function open(next: Draft) {
    if ((dirty.current || pending.current) && !(await save())) return;
    current.current = next;
    setState((s) => ({ ...s, draft: next, status: next.updated ? "Opened on this browser" : "New draft" }));
  }
  return { ...state, edit, quantity, save, open };
}
