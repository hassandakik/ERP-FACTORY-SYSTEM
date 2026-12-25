import { useQuery, type UseQueryOptions } from "@tanstack/react-query";

/**
 * The query an edit form is filled from. Opening the form always reads the
 * document again, and `data` stays empty until that read ends: a form filled
 * from a cached copy would carry an old `editVersion`, and the server would
 * refuse the save although nobody else changed the document. When the read
 * fails or the device is offline, the cached copy is used as before.
 */
export function useEditSourceQuery<Data>(options: UseQueryOptions<Data>) {
  const query = useQuery<Data>({ ...options, refetchOnMount: "always" });
  const waiting = query.fetchStatus === "fetching" && !query.isFetchedAfterMount;
  return { data: waiting ? undefined : query.data, isLoading: query.isLoading || waiting, error: query.error };
}
