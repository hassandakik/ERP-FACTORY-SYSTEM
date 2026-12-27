import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useHistoryViewState } from "./use-history-view-state";
import { isRecord } from "@shared/typeGuards";

const FILTER_STATE_VERSION = 1;

export type FilterStateAction<T> = T | ((current: T) => T);

interface StoredFilterState {
  version: number;
  filters: unknown;
}

export interface UsePaginatedFilterStateOptions<T extends Record<string, unknown>> {
  createInitialFilters: () => T;
  /** Remember the filters for the browser session under this key. */
  storageKey?: string;
  /** Without a `storageKey`: names this list, so Back returns to the same filters and page. */
  viewKey?: string;
  /** Back to the first page when this changes, the company for example. Undefined means not known yet. */
  resetPageKey?: string | number;
  initialPage?: number;
}

function restoreMatchingShape<T>(candidate: unknown, defaults: T): T {
  if (Array.isArray(defaults)) {
    return (Array.isArray(candidate) ? candidate : defaults) as T;
  }

  if (isRecord(defaults)) {
    if (!isRecord(candidate)) return defaults;
    const restored: Record<string, unknown> = {};
    for (const [key, defaultValue] of Object.entries(defaults)) {
      restored[key] = restoreMatchingShape(candidate[key], defaultValue);
    }
    return restored as T;
  }

  return (typeof candidate === typeof defaults ? candidate : defaults) as T;
}

export function readPersistedFilters<T extends Record<string, unknown>>(
  storageKey: string | undefined,
  defaults: T
): T {
  if (!storageKey || typeof sessionStorage === "undefined") return defaults;

  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return defaults;
    const stored = JSON.parse(raw) as StoredFilterState;
    if (stored.version !== FILTER_STATE_VERSION) return defaults;
    return restoreMatchingShape(stored.filters, defaults);
  } catch {
    return defaults;
  }
}

export function persistFilters<T extends Record<string, unknown>>(storageKey: string | undefined, filters: T): void {
  if (!storageKey || typeof sessionStorage === "undefined") return;

  try {
    sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        version: FILTER_STATE_VERSION,
        filters,
      } satisfies StoredFilterState)
    );
  } catch {
    // Storage can be unavailable in private browsing or constrained webviews.
  }
}

/** Calls `reset` when the key moves from one known value to another, but not while it is still loading. */
function useResetOnChange(key: string | number | undefined, reset: () => void) {
  const [seen, setSeen] = useState(key);
  if (key === undefined || key === seen) return;
  setSeen(key);
  if (seen !== undefined) reset();
}

/** Replaces a value, or works the next one out from the current one. */
const nextValue = <V>(next: FilterStateAction<V>, current: V): V =>
  typeof next === "function" ? (next as (value: V) => V)(current) : next;

export function usePaginatedFilterState<T extends Record<string, unknown>>({
  createInitialFilters,
  storageKey,
  viewKey = storageKey ?? "default",
  resetPageKey,
  initialPage = 1,
}: UsePaginatedFilterStateOptions<T>) {
  const defaultsRef = useRef<T | null>(null);
  if (!defaultsRef.current) defaultsRef.current = createInitialFilters();
  const defaults = defaultsRef.current;

  const [activeStorageKey, setActiveStorageKey] = useState(storageKey);
  const [filters, setFiltersState] = useHistoryViewState<T>(`paginated:${viewKey}:filters`, () =>
    readPersistedFilters(storageKey, defaults)
  );
  const [page, setPage] = useHistoryViewState(`paginated:${viewKey}:page`, initialPage);
  useResetOnChange(resetPageKey, () => setPage(initialPage));

  useEffect(() => {
    if (storageKey === activeStorageKey) return;
    setFiltersState(readPersistedFilters(storageKey, defaults));
    setPage(initialPage);
    setActiveStorageKey(storageKey);
  }, [activeStorageKey, defaults, initialPage, storageKey, setFiltersState, setPage]);

  useEffect(() => {
    if (storageKey !== activeStorageKey) return;
    persistFilters(storageKey, filters);
  }, [activeStorageKey, filters, storageKey]);

  const setFilters = useCallback(
    (next: FilterStateAction<T>) => {
      setFiltersState((current) => nextValue(next, current));
      setPage(initialPage);
    },
    [initialPage, setFiltersState, setPage]
  );

  const updateFilters = useCallback(
    (next: Partial<T> | ((current: T) => Partial<T>)) => {
      setFiltersState((current) => ({
        ...current,
        ...(typeof next === "function" ? next(current) : next),
      }));
      setPage(initialPage);
    },
    [initialPage, setFiltersState, setPage]
  );

  const setFilter = useCallback(
    <K extends keyof T>(key: K, next: FilterStateAction<T[K]>) => {
      setFiltersState((current) => ({ ...current, [key]: nextValue(next, current[key]) }));
      setPage(initialPage);
    },
    [initialPage, setFiltersState, setPage]
  );

  const resetFilters = useCallback(() => {
    setFiltersState(defaults);
    setPage(initialPage);
  }, [defaults, initialPage, setFiltersState, setPage]);

  const hasActiveFilters = useMemo(() => JSON.stringify(filters) !== JSON.stringify(defaults), [defaults, filters]);

  return {
    filters,
    page,
    setPage,
    setFilter,
    setFilters,
    updateFilters,
    resetFilters,
    hasActiveFilters,
  };
}
