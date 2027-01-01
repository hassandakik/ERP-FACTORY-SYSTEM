// Query refetches that follow a company selection attempt in useCompanySelectionState.
import { isCompanySessionQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";
import { refreshLists } from "@/lib/refreshGroups";

/** The first activation also refreshes the signed-in user, whose role follows the company. */
export function refetchAuthenticatedUser() {
  refreshLists([
    {
      queryKey: [API.auth.me.path],
      exact: true,
      refetchType: "active",
    },
  ]);
}

/** After a refused switch, re-read the still-current company's mounted queries. */
export function refetchCompanySessionQueries() {
  refreshLists([
    {
      predicate: (query) => isCompanySessionQueryKey(query.queryKey),
      refetchType: "active",
    },
  ]);
}
