// Extracted from ./useFactoryPosSaleActions.ts to keep that module under the source-size cap.
import { queryClient } from "@/lib/queryClient";

/** Refresh every cached REF SAC master-bale stock query. */
export function invalidateRefSacStock() {
  void queryClient.invalidateQueries({
    predicate: (query) =>
      typeof query.queryKey[0] === "string" && query.queryKey[0].startsWith("/api/factory/master-bales"),
  });
}
