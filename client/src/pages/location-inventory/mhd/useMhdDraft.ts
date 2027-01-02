import { syncAccount, panelChanged } from "./mhdAccountSync";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MhdRow } from "./MhdCoverage";
import { deleteDraft, setQuantity, checkpoint, commitDraft, listDrafts, newDraft, type Draft } from "./mhdDraftStorage";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";

function initial(scope: string) {
  try {
    const list = listDrafts(scope);
    return {
      list,
      draft: newDraft(),
      status: locationInventoryText("location-inventory.newDraft"),
    };
  } catch {
    return {
      list: [],
      draft: newDraft(),
      status: locationInventoryText("location-inventory.cannotReadBrowserStorage"),
    };
  }
}

const changedElsewhere = () => locationInventoryText("location-inventory.changedElsewhereSaveCreates");

const openedStatus = (draft: Draft) =>
  draft.updated
    ? locationInventoryText("location-inventory.openedOnThisBrowser")
    : locationInventoryText("location-inventory.newDraft");

function savedStatus(conflict: boolean, editedMeanwhile: boolean) {
  if (conflict) return locationInventoryText("location-inventory.changedElsewhereSavedAs");
  return editedMeanwhile
    ? locationInventoryText("location-inventory.unsaved")
    : locationInventoryText("location-inventory.savedOnThisBrowser");
}

/** Keeps the saved drafts in step with the account: on open, every minute, and when the browser comes back. */
function useAccountSync(scope: string, onSynced: (list: Draft[]) => void) {
  const [syncStatus, setSyncStatus] = useState("");
  const refresh = useCallback(() => {
    setSyncStatus(locationInventoryText("location-inventory.syncingAccount"));
    void syncAccount(scope)
      .then(() => {
        onSynced(listDrafts(scope));
        setSyncStatus(locationInventoryText("location-inventory.accountSynced"));
      })
      .catch(() => setSyncStatus(locationInventoryText("location-inventory.syncRetry")));
  }, [scope, onSynced]);
  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener(panelChanged, refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(panelChanged, refresh);
    };
  }, [refresh]);
  return { syncStatus, refresh };
}

export function useMhdDraft(scope: string) {
  const [state, setState] = useState(() => initial(scope));
  const [tab] = useState(() => crypto.randomUUID());
  const current = useRef(state.draft);
  const dirty = useRef(false);
  const pending = useRef<Promise<boolean> | null>(null);
  const showList = useCallback((list: Draft[]) => setState((s) => ({ ...s, list })), []);
  const { syncStatus, refresh } = useAccountSync(scope, showList);
  const edit = useCallback(
    (next: Draft) => {
      const draft = { ...next, updated: Date.now() };
      current.current = draft;
      dirty.current = true;
      let status = locationInventoryText("location-inventory.unsaved");
      try {
        checkpoint(scope, tab, draft);
      } catch {
        status = locationInventoryText("location-inventory.recoveryUnavailableSaveNow");
      }
      setState((s) => ({ ...s, draft, status }));
    },
    [scope, tab]
  );
  const quantity = useCallback((row: MhdRow, qty: number) => edit(setQuantity(current.current, row, qty)), [edit]);
  function save() {
    if (pending.current) return pending.current;
    const snapshot = current.current;
    setState((s) => ({ ...s, status: locationInventoryText("location-inventory.savingDraft") }));
    pending.current = commitDraft(scope, tab, snapshot)
      .then(({ saved, conflict }) => {
        dirty.current = current.current !== snapshot;
        const draft = dirty.current ? { ...current.current, id: saved.id, revision: saved.revision } : saved;
        current.current = draft;
        if (dirty.current) checkpoint(scope, tab, draft);
        const list = listDrafts(scope);
        setState({ draft, list, status: savedStatus(conflict, dirty.current) });
        refresh();
        return !dirty.current;
      })
      .catch(() => {
        dirty.current = true;
        setState((s) => ({ ...s, status: locationInventoryText("location-inventory.saveFailedRetry") }));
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
        const isOpenDraft = e.key === scope + current.current.id;
        setState((s) => ({ ...s, list, status: isOpenDraft ? changedElsewhere() : s.status }));
      } catch {
        setState((s) => ({ ...s, status: locationInventoryText("location-inventory.cannotReadBrowserStorage") }));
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
    setState((s) => ({ ...s, draft: next, status: openedStatus(next) }));
  }
  async function remove(target: Draft) {
    try {
      const removed = await deleteDraft(scope, target, () => {
        if (pending.current) return false;
        if (current.current.id === target.id && dirty.current) {
          localStorage.removeItem(scope + "pending:" + tab);
        }
        return true;
      });
      const list = listDrafts(scope);
      if (!removed) {
        setState((s) => ({ ...s, list, status: locationInventoryText("location-inventory.deleteFailed") }));
        return false;
      }
      if (current.current.id === target.id) {
        current.current = newDraft();
        dirty.current = false;
        setState({ list, draft: current.current, status: openedStatus(current.current) });
      } else setState((s) => ({ ...s, list }));
      refresh();
      return true;
    } catch {
      setState((s) => ({ ...s, status: locationInventoryText("location-inventory.deleteFailed") }));
      return false;
    }
  }
  return { ...state, syncStatus, edit, quantity, save, open, remove };
}
