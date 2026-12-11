import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useQuery } from "@tanstack/react-query";
import type { Container, Supplier } from "@shared/schema";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useErpCostFields } from "@/hooks/useErpCostFields";
import { areErpExportCostsHidden } from "@shared/erpPageGrantInput";
import type { SoldContainer, SpContainerWithLines } from "./types";
import { API } from "@/lib/api/endpoints";

interface SelectedCompany {
  id: number;
  companyType?: string;
}

export function useContainerQueries(
  selectedCompany: SelectedCompany | null | undefined,
  isSupplierPartner: boolean,
  isFactory: boolean
) {
  const costFields = useErpCostFields();
  const hideContainerCosts = !costFields || costFields.includes("container_costs");
  const canExportCosts = !!costFields && !areErpExportCostsHidden(costFields, "container_costs");

  const { data: currentUser } = useQuery<{ role?: string; currentRole?: string | null }>({
    queryKey: [API.auth.me.path],
  });
  const _allowedRoles = ["Admin", "Owner", "Developer"];
  const isPrivilegedRole =
    _allowedRoles.includes(currentUser?.currentRole ?? "") || _allowedRoles.includes(currentUser?.role ?? "");
  const isDeveloper = hasRolePermission(currentUser?.role, "system.developer");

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
        throw new Error(body.message || "Unable to load container list");
      }
      const data: unknown = await response.json();
      if (!Array.isArray(data)) throw new Error("Container API returned an invalid list");
      return data as Container[];
    },
    staleTime: 0,
    enabled: !!selectedCompany?.id,
  });
  const allContainers = (rawContainers ?? [])
    .slice()
    .sort((a, b) => new Date(b.importDate).getTime() - new Date(a.importDate).getTime());

  const { data: soldContainers = [], isLoading: isSoldLoading } = useQuery<SoldContainer[]>({
    queryKey: ["/api/containers/sold", selectedCompany?.id],
    enabled: !!selectedCompany?.id && !isSupplierPartner,
  });

  const spContainersQuery = useQuery<SpContainerWithLines[]>({
    queryKey: companyQueryKey("/api/sp/containers", selectedCompany?.id),
    queryFn: async () => {
      const response = await fetch("/api/sp/containers", { credentials: "include" });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.message || "Unable to load Supplier Partner containers");
      }
      const data: unknown = await response.json();
      if (!Array.isArray(data)) throw new Error("Supplier Partner container API returned an invalid list");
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

  const { data: freightStatusMap = {} } = useQuery<
    Record<number, { totalFreight: number; totalPaid: number; status: string }>
  >({
    queryKey: ["/api/factory/containers/freight-status"],
    queryFn: async () => {
      const res = await fetch("/api/factory/containers/freight-status");
      if (!res.ok) return {};
      return res.json();
    },
    enabled: !!selectedCompany?.id && isFactory,
  });

  return {
    allContainers,
    soldContainers,
    spContainersQuery,
    suppliers,
    freightStatusMap,
    isLoading,
    containersError,
    containersFetching,
    hasLoadedContainers: rawContainers !== undefined,
    hasLoadedSuppliers,
    refetchContainers,
    isSoldLoading,
    hideContainerCosts,
    canExportCosts,
    isDeveloper,
    isPrivilegedRole,
  };
}
