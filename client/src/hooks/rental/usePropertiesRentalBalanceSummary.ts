import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { API } from "@/lib/api/endpoints";
import { sumPropertiesRentBalances } from "@/pages/properties/property-rental/paymentsReceiptMath";

/** One company-scoped cache and posted ledger basis for the two rental pages. */
export function usePropertiesRentalBalanceSummary(companyId: number | undefined, enabled: boolean) {
  const query = useQuery<{ rentAndCashBalance: number | null; depositBalance: number | null }>({
    queryKey: [API.properties.rentalPayments.path, { companyId, view: "warehouse-balance-summary" }],
    enabled: enabled && !!companyId,
    queryFn: async () => {
      const response = await apiRequest("GET", API.properties.rentalBalanceSummary.path);
      return response.json();
    },
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: visibleTabInterval(30000),
    refetchIntervalInBackground: false,
  });
  const rentAndCashBalance = enabled && !query.isError ? (query.data?.rentAndCashBalance ?? null) : null;
  const depositBalance = enabled && !query.isError ? (query.data?.depositBalance ?? null) : null;
  return {
    rentAndCashBalance,
    depositBalance,
    totalBalance: sumPropertiesRentBalances(rentAndCashBalance, depositBalance),
  };
}
