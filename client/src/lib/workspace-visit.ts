import { createContext, useContext, useSyncExternalStore } from "react";
import { getWorkspaceHistoryEntryKey } from "./erp-navigation-history";

export const VisitContext = createContext<string | null>(null);

export function useVisitKey() {
  return useContext(VisitContext) ?? getWorkspaceHistoryEntryKey();
}

// Wouter emits pushState and replaceState even when only the query or entry
// changes. A pathname subscription alone misses those visits.
function subscribe(notify: () => void) {
  const events = ["pushState", "replaceState", "popstate", "hashchange"];
  for (const event of events) window.addEventListener(event, notify);
  return () => {
    for (const event of events) window.removeEventListener(event, notify);
  };
}

export function useActiveVisit() {
  return useSyncExternalStore(subscribe, getWorkspaceHistoryEntryKey, () => null);
}

// A confirmed discard must not resurrect an edited form on browser Forward.
export const DISCARD_VISIT = "workspace:discard-visit";
