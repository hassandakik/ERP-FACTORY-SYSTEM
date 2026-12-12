import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { useQuery } from "@tanstack/react-query";
import { useAppMode } from "@/contexts/AppModeContext";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";
import type { AppMode } from "@/lib/factoryApi";
import type { DataToolsLocation, DataToolsStockItem } from "./types";

export type DataToolsAppMode = AppMode;

/** The shared, read-only data every data tool needs: who, where, and the item/location lists. */
export interface DataToolsReferenceData {
  selectedCompany: { id: number; name: string } | null;
  appMode: DataToolsAppMode;
  currentUserRole: string | undefined;
  locations: DataToolsLocation[];
  allStockItems: DataToolsStockItem[];
}

export function useDataToolsReferenceData(): DataToolsReferenceData {
  const { selectedCompany } = useCompany();
  const appMode = useAppMode();
  const { data: currentUser } = useQuery<{ role?: string }>({ queryKey: [API.auth.me.path] });

  const { data: locations = [] } = useQuery<DataToolsLocation[]>({
    queryKey: [API.locations.list.path, selectedCompany?.id],
    enabled: !!selectedCompany,
  });

  const { data: allStockItems = [] } = useQuery<DataToolsStockItem[]>({
    queryKey: [API.stockItems.light.path, selectedCompany?.id],
    enabled: !!selectedCompany && hasRolePermission(currentUser?.role, "system.developer"),
    staleTime: 10 * 60 * 1000,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  return {
    selectedCompany: selectedCompany ?? null,
    appMode,
    currentUserRole: currentUser?.role,
    locations,
    allStockItems,
  };
}

/** What the signed-in role may do on the Data Tools tab. */
export function dataToolsAccess(role: string | undefined, appMode: DataToolsAppMode) {
  return {
    canManageData: ["Admin", "Owner", "Developer"].includes(role || ""),
    isDeveloperWorkspace: hasRolePermission(role, "system.developer") && appMode !== "factory",
  };
}
