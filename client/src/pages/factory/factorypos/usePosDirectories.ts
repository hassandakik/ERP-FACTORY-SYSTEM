import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { PosCustomer, PosLocation } from "./types";
import { API } from "@/lib/api/endpoints";
export function usePosDirectories(selectedCompany: ReturnType<typeof useCompany>["selectedCompany"]) {
  const { data: locations } = useQuery<PosLocation[]>({
    queryKey: companyQueryKey(API.locations.list.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  const { data: allCustomers } = useQuery<PosCustomer[]>({
    queryKey: companyQueryKey(API.factory.customers.path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
  });
  return { locations, allCustomers };
}
