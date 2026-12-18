import { useCompany } from "@/contexts/CompanyContext";
export function useInventoryScope() {
  const { selectedCompany, isLoading, isSyncingCompany, isCheckingCompanySession, error } = useCompany();
  const scopeReady = !!selectedCompany?.id && !isLoading && !isCheckingCompanySession && !isSyncingCompany && !error;
  return { selectedCompany, scopeReady };
}
