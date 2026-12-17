import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { useQuery } from "@tanstack/react-query";
import type { Container } from "@shared/schema";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
export function useOtwContainers(selectedCompany: ReturnType<typeof useCompany>["selectedCompany"]) {
  return useQuery<Container[]>({
    // This page only needs OTW id/status/grandTotal. Keep the compact profile
    // in queryKey[0] because the shared React Query fetcher uses that element
    // as the literal request URL.
    queryKey: companyQueryKey(erpEndpoints.otwSummary, selectedCompany?.id),
    enabled: !!selectedCompany?.id,
  });
}
