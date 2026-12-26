import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { selectAccountsArray, type AccountsAllPayload } from "@/lib/accountsAllPayload";
import type { Account } from "./types";
import { API } from "@/lib/api/endpoints";
import { dashboardText } from "@/i18n/catalog/dashboard";

export function useDashboardQuery(
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"],
  modeApiRequest: import("../../lib/factoryApiHelpers").RequestDelegate
) {
  return useQuery<AccountsAllPayload<Account>, Error, Account[]>({
    queryKey: [API.accounts.all.path, selectedCompany?.id],
    queryFn: async () => {
      const response = await modeApiRequest("GET", API.accounts.all.path);
      if (!response.ok) throw new Error(dashboardText("dashboard.failedToFetchAccounts"));
      return (await response.json()) as AccountsAllPayload<Account>;
    },
    select: selectAccountsArray,
    enabled: !!selectedCompany,
  });
}
