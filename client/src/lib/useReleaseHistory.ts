import { useQuery } from "@tanstack/react-query";
import { fetchReleaseHistory, readReleaseBuild } from "./releaseBuild";

const RETRY_MS = 5 * 60 * 1000;

/** Normal builds fetch the full history only when requested. During a pending
 * build, both sidebar and dialog subscribe to the same recovery query. */
export function useReleaseHistory(enabled = true) {
  const build = readReleaseBuild();
  return useQuery({
    queryKey: ["release-history", build.version, build.commit],
    queryFn: ({ signal }) => fetchReleaseHistory(signal, build),
    enabled,
    staleTime: build.syncing ? 0 : Infinity,
    gcTime: Infinity,
    refetchInterval: (query) => build.syncing && query.state.data?.[0].syncing !== false ? RETRY_MS : false,
    refetchIntervalInBackground: !!build.syncing,
    retry: 1,
  });
}
