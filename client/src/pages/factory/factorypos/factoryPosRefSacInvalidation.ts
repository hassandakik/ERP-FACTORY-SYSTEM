// Extracted from ./useFactoryPosSaleActions.ts to keep that module under the source-size cap.
import { refreshLists } from "@/lib/refreshGroups";

/** Refresh every cached REF SAC master-bale stock query. */
export function invalidateRefSacStock() {
  refreshLists([
    {
      predicate: (query) =>
        typeof query.queryKey[0] === "string" && query.queryKey[0].startsWith("/api/factory/master-bales"),
    },
  ]);
}
