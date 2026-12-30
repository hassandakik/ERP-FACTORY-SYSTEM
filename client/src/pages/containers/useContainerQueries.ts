import { useQuery } from "@tanstack/react-query";
import type { Container, Supplier } from "@shared/schema";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useErpCostFields } from "@/hooks/useErpCostFields";
import { areErpExportCostsHidden } from "@shared/erpPageGrantInput";
import type { SpContainerWithLines } from "./types";
import { API } from "@/lib/api/endpoints";
import { containersText } from "@/i18n/catalog/containers";

interface SelectedCompany {
  id: number;
  companyType?: string;
}

export function useContainerQueries(selectedCompany: SelectedCompany | null | undefined, isSupplierPartner: boolean) {
  const costFields = useErpCostFields();
  const hideContainerCosts = !costFields || costFields.includes("container_costs");
  const canExportCosts = !!costFields && !areErpExportCostsHidden(costFields, "container_costs");

  const {
    data: rawContainers,
    isLoading,
    isFetching: containersFetching,
    error: containersError,
    refetch: refetchContainers,
  } = useQuery<Container[]>({
    queryKey: ["/api/containers/active", selectedCompany?.id],
    queryFn: async () => {
      const response = await fetch("/api/containers/active", { credentials: "include" });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || containersText("containers.unableToLoadContainer"));
      }
      const data: unknown = await response.json();
      if (!Array.isArray(data)) throw new Error(containersText("containers.containerApiReturnedAn"));
      return data as Container[];
    },
    staleTime: 0,
    enabled: !!selectedCompany?.id,
  });
  const sold = useQuery<Container[]>({
    queryKey: ["/api/containers/sold", selectedCompany?.id, "directory"],
    enabled: !!selectedCompany?.id && !isSupplierPartner,
    staleTime: 0,
    queryFn: async () => {
      const response = await fetch("/api/containers/sold", { credentials: "include" });
      if (!response.ok) throw new Error(containersText("containers.unableToLoadContainer"));
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error(containersText("containers.containerApiReturnedAn"));
      return rows.map(row => ({
        ...row, id: row.containerId ?? row.id, status: "SOLD", linkedDestinationCompanyName: row.customerName, shopName: row.customerName ?? row.shopName
      }));
    },
  });
  const directory = new Map<number, Container>();
  for (const row of rawContainers ?? []) directory.set(row.id, row);
  if (!isSupplierPartner) {
    for (const row of sold.data ?? []) directory.set(row.id, row);
  }
  const allContainers = Array.from(directory.values())
    .slice()
    .sort((a, b) => new Date(b.importDate).getTime() - new Date(a.importDate).getTime());

  const spContainersQuery = useQuery<SpContainerWithLines[]>({
    queryKey: companyQueryKey("/api/sp/containers", selectedCompany?.id),
    queryFn: async () => {
      const response = await fetch("/api/sp/containers", { credentials: "include" });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message || containersText("containers.unableToLoadSupplier"));
      }
      const data: unknown = await response.json();
      if (!Array.isArray(data)) throw new Error(containersText("containers.supplierPartnerContainerApi"));
      return data as SpContainerWithLines[];
    },
    enabled: !!selectedCompany?.id && isSupplierPartner,
  });

  const suppliersPath = isSupplierPartner ? API.suppliers.list.path : "/api/suppliers?allowParentFallback=true";
  const { data: suppliers = [], isSuccess: hasLoadedSuppliers } = useQuery<Supplier[]>({
    queryKey: companyQueryKey(
      API.suppliers.list.path,
      selectedCompany?.id,
      isSupplierPartner ? "strict" : "allow-parent-fallback"
    ),
    queryFn: async () => {
      const res = await fetch(suppliersPath, { credentials: "include" });
      if (!res.ok) throw res;
      return res.json();
    },
    enabled: !!selectedCompany?.id,
  });

  return {
    allContainers,
    spContainersQuery,
    suppliers,
    isLoading: isLoading || (!isSupplierPartner && sold.isLoading),
    containersError: containersError ?? sold.error,
    containersFetching: containersFetching || sold.isFetching,
    hasLoadedContainers: rawContainers !== undefined,
    hasLoadedSuppliers,
    refetchContainers: () => Promise.all([refetchContainers(), ...(!isSupplierPartner ? [sold.refetch()] : [])]),
    hideContainerCosts,
    canExportCosts,
  };
}
