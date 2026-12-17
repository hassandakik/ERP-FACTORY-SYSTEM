// Query refetches that follow a company selection attempt in useCompanySelectionState.
import { queryClient } from "@/lib/queryClient";
import { isCompanySessionQueryKey } from "@/lib/companyQueryScope";
import { API } from "@/lib/api/endpoints";

/** The first activation also refreshes the signed-in user, whose role follows the company. */
export function refetchAuthenticatedUser() {
  void queryClient.invalidateQueries({
    queryKey: [API.auth.me.path],
    exact: true,
    refetchType: "active",
  });
}

/** After a refused switch, re-read the still-current company's mounted queries. */
export function refetchCompanySessionQueries() {
  void queryClient.invalidateQueries({
    predicate: (query) => isCompanySessionQueryKey(query.queryKey),
    refetchType: "active",
  });
}
