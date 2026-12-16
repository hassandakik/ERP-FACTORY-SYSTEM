import { useCallback, useLayoutEffect, useState, type Dispatch, type SetStateAction } from "react";
import { useVisitKey } from "@/lib/workspace-visit";
import { readViewField, saveViewField } from "@/lib/workspace-memory";

/**
 * Opt-in browsing state for a single history visit, not a route-wide preference.
 * Call only for immutable UI values (filters, IDs, sort, pagination, expanded
 * sets). The captured key prevents late effects writing to another visit.
 */
export function useHistoryViewState<T>(field: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const entry = useVisitKey();
  const key = entry ? `${entry}:${field}` : null;
  const [stored, setStored] = useState(() => ({ key, value: readViewField(key, initial) }));

  // A route may reuse the same component on a different history entry.
  if (stored.key !== key) {
    const next = { key, value: readViewField(key, initial) };
    setStored(next);
  }

  const value = stored.key === key ? stored.value : readViewField(key, initial);
  useLayoutEffect(() => {
    if (entry && key) saveViewField(entry, key, value);
  }, [entry, key, value]);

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
