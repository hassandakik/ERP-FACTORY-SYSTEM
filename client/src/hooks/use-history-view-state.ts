import { useCallback, useLayoutEffect, useState, type Dispatch, type SetStateAction } from "react";
import { getWorkspaceHistoryEntryKey } from "@/lib/erp-navigation-history";

// Deliberately memory-only: no form drafts, transaction records or credentials.
// Bounded by entry/field count so abandoned forward history cannot grow forever.
const snapshots = new Map<string, unknown>();
const MAX_FIELDS = 2000;

function read<T>(key: string | null, initial: T | (() => T)): T {
  if (key && snapshots.has(key)) return snapshots.get(key) as T;
  return typeof initial === "function" ? (initial as () => T)() : initial;
}

/**
 * Opt-in browsing state for a single history visit, not a route-wide preference.
 * Call only for immutable UI values (filters, IDs, sort, pagination, expanded
 * sets). The captured key prevents late effects writing to another visit.
 */
export function useHistoryViewState<T>(field: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const entry = getWorkspaceHistoryEntryKey();
  const key = entry ? `${entry}:${field}` : null;
  const [stored, setStored] = useState(() => ({ key, value: read(key, initial) }));

  // A route may reuse the same component on a different history entry.
  if (stored.key !== key) {
    const next = { key, value: read(key, initial) };
    setStored(next);
  }

  const value = stored.key === key ? stored.value : read(key, initial);
  useLayoutEffect(() => {
    if (!key) return;
    snapshots.delete(key);
    snapshots.set(key, value);
    while (snapshots.size > MAX_FIELDS) {
      const oldest = snapshots.keys().next().value;
      if (oldest === undefined) break;
      snapshots.delete(oldest);
    }
  }, [key, value]);

  const setValue: Dispatch<SetStateAction<T>> = useCallback(
    (next: SetStateAction<T>) => {
      setStored((current) => ({
        key,
        value: typeof next === "function" ? (next as (previous: T) => T)(current.value) : next,
      }));
    },
    [key]
  );
  return [value, setValue];
}

/**
 * Binds a page prefix once so call sites stay short:
 * `const useViewState = scopedHistoryViewState("daybook");` then `useViewState("search", "")`.
 */
export function scopedHistoryViewState(prefix: string) {
  return function useScopedHistoryViewState<T>(field: string, initial: T | (() => T)) {
    return useHistoryViewState<T>(`${prefix}:${field}`, initial);
  };
}
