import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { useParallelPrefetch } from "@/hooks/useParallelPrefetch";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { FACTORY_V5_CREATE_SNAPSHOT, FACTORY_V5_EDIT_SNAPSHOT } from "@/lib/factoryAllocationReadModel";
import { fetchAllV5AllocationData, type V5AllocationData } from "@/lib/v5AllocationPaginationClient";
import { customerProformaQuery, proformaCustomersQuery, proformaProductsQuery } from "./proformaReferenceQueries";

/**
 * The complete allocation snapshot a full-page proforma form waits for. The form
 * mounts only once it is there, so what the form reads itself is requested
 * alongside it. `allowed` is the page's own permission decision for both.
 */
export function useCreateProformaAllocation(allowed: boolean) {
  const { selectedCompany } = useCompany();
  const enabled = allowed && Boolean(selectedCompany?.id);
  useParallelPrefetch([proformaCustomersQuery(), proformaProductsQuery()], enabled);
  return useQuery<V5AllocationData>({
    queryKey: companyQueryKey(FACTORY_V5_CREATE_SNAPSHOT, selectedCompany?.id),
    queryFn: () => fetchAllV5AllocationData(new URLSearchParams({ includeCurrentStock: "1" })),
    enabled,
    staleTime: 0,
    refetchOnMount: "always",
    retry: 1,
    refetchOnWindowFocus: true,
  });
}

export function useEditProformaAllocation(proformaId: number, allowed: boolean) {
  const { selectedCompany } = useCompany();
  const enabled = allowed && Boolean(selectedCompany?.id);
  useParallelPrefetch([customerProformaQuery(proformaId), proformaProductsQuery()], enabled);
  return useQuery<V5AllocationData>({
    queryKey: companyQueryKey(FACTORY_V5_EDIT_SNAPSHOT, selectedCompany?.id, proformaId),
    queryFn: () => fetchAllV5AllocationData(),
    enabled,
    staleTime: 15000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
}
