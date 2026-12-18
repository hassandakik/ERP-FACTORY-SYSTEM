import { classifyRealtimeWrite, shouldEmitWriteInvalidation } from "@shared/realtimeInvalidation";

import { useContext, useLayoutEffect } from "react";
import { QueryClientContext, type Query, type QueryClient } from "@tanstack/react-query";
import { captureCompanyReadSnapshot, companyReadCacheIdentity } from "@/lib/companyCacheScope";
import {
  STABLE_REFERENCE_API_ENDPOINTS,
  STABLE_SETTINGS_API_ENDPOINTS,
  ACCESS_API_ENDPOINTS,
} from "@/lib/queryPolicies";
import { onWorkspaceWrite } from "@/lib/workspace-write";
import { createPendingInvalidation, queryMatchesPendingInvalidation } from "./queryMatchesPendingInvalidation";

const reference = new Set<string>([
  ...STABLE_REFERENCE_API_ENDPOINTS,
  ...STABLE_SETTINGS_API_ENDPOINTS,
  ...ACCESS_API_ENDPOINTS,
]);

function pendingForWrite(method: string, path: string) {
  if (!shouldEmitWriteInvalidation(method, path)) return null;
  const change = classifyRealtimeWrite(path, undefined);
  if (!change.topics?.length) return null;
  const pending = createPendingInvalidation();
  pending.topics = new Set(change.topics);
  pending.locationIds = new Set(change.locationIds);
  pending.hasUnscopedLocation = !pending.locationIds.size;
  return pending;
}

function matchesWrite(query: Query, pending: ReturnType<typeof createPendingInvalidation>) {
  const url = query.queryKey[0];
  if (typeof url !== "string") return false;
  if (reference.has(url.split("?", 1)[0]) && !pending.topics.has("reference") && !pending.topics.has("fx"))
    return false;
  return queryMatchesPendingInvalidation(query, pending);
}

function canRefresh(query: Query, identity: string) {
  if (companyReadCacheIdentity() !== identity || captureCompanyReadSnapshot().transitioning) return false;
  return query.state.isInvalidated && query.state.data !== undefined && query.state.fetchStatus === "idle";
}

// The workspace owns this subscription, not the inactive Activity. Only
// previously observed, populated queries can qualify for a return refresh.
function watchWorkspace(client: QueryClient) {
  const cache = client.getQueryCache();
  const inactive = new WeakMap<Query, string>();
  let disposed = false;
  const unsubscribe = cache.subscribe((event) => {
    const query = event.query;
    if (event.type === "observerRemoved" && !query.getObserversCount() && query.state.data !== undefined) {
      inactive.set(query, companyReadCacheIdentity());
    }
    if (event.type !== "observerAdded") return;
    const identity = inactive.get(query);
    if (!identity || !query.state.isInvalidated) return;
    const observer = event.observer;
    // Let TanStack finish subscribing and start any configured mount fetch.
    // A pending request or a direct setQueryData update takes precedence.
    queueMicrotask(() => {
      if (disposed || !observer.hasListeners() || observer.getCurrentQuery() !== query) return;
      if (!canRefresh(query, identity)) return;
      if (!observer.getCurrentResult().isEnabled || query.isStatic()) return;
      void observer.refetch({ cancelRefetch: false });
    });
  });

  const stopWrites = onWorkspaceWrite(client, (method, path) => {
    const pending = pendingForWrite(method, path);
    if (!pending) return;
    const identity = companyReadCacheIdentity();
    for (const query of cache.getAll()) {
      if (inactive.get(query) !== identity || query.getObserversCount()) continue;
      if (!matchesWrite(query, pending)) continue;
      // An earlier read can otherwise finish after the save and reset the
      // invalidation flag with a pre-edit total. Leave live observers alone.
      if (query.state.fetchStatus !== "idle") void query.cancel({ revert: true });
      query.invalidate();
    }
  });
  return () => {
    disposed = true;
    unsubscribe();
    stopWrites();
  };
}

export function useWorkspaceRefresh() {
  const client = useContext(QueryClientContext);
  useLayoutEffect(() => client && watchWorkspace(client), [client]);
}
