import { useEffect, useRef } from "react";
import { hashKey, useQueryClient, type QueryFunction, type QueryKey } from "@tanstack/react-query";

/** Any `queryOptions(...)` result, whatever it returns: a prefetch only fills the cache. */
interface PrefetchableQuery {
  queryKey: QueryKey;
  queryFn?: unknown;
}

/**
 * Starts reads that a child asks for later, in the same trip as the page's own
 * first request. The child's `useQuery` with the same options then finds them
 * loaded or on their way.
 *
 * Nothing is shown from here. A refused or failed prefetch stays silent, and the
 * child still makes and reports its own request. `enabled` must carry the same
 * permission checks as the page's own request.
 */
export function useParallelPrefetch(queries: readonly PrefetchableQuery[], enabled: boolean): void {
  const client = useQueryClient();
  const latest = useRef(queries);
  latest.current = queries;
  const scope = hashKey(queries.map((query) => query.queryKey));
  useEffect(() => {
    if (!enabled) return;
    for (const { queryKey, queryFn } of latest.current)
      void client.prefetchQuery({ queryKey, queryFn: queryFn as QueryFunction });
  }, [client, enabled, scope]);
}
