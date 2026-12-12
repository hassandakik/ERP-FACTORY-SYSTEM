// Read-only lists the Location Inventory page needs whatever is open: locations, categories,
// the WhatsApp capability and the all-locations negative-stock rows.
import { useQuery } from "@tanstack/react-query";
import type { AuthMe } from "@shared/apiTypes";
import { API } from "@/lib/api/endpoints";
import {
  fetchCompanyLocations,
  fetchLocationWhatsappCapability,
  fetchNegativeInventory,
  fetchStockCategories,
  LOCATION_INVENTORY_PATHS as PATHS,
} from "@/lib/api/locationInventoryReads";
import type { InventoryLocation as Location, NegativeInventoryRow } from "./locationInventoryTypes";
import type { LocationDirectory, LocationSelection, StockCategory } from "./locationInventoryFeatureTypes";

interface UseLocationDirectoryParams {
  posUser?: AuthMe;
  companyId: number | undefined;
  selection: Pick<LocationSelection, "location" | "showAllStock" | "showNegativeStock">;
}

export function useLocationDirectory({ posUser, companyId, selection }: UseLocationDirectoryParams): LocationDirectory {
  // Fail closed in the UI if the permission service is unavailable. The server
  // remains the authoritative permission boundary for every group/config write.
  const { data: whatsappCapability } = useQuery<{ canManage: boolean }>({
    queryKey: companyId ? [PATHS.whatsappCapability, companyId] : [],
    queryFn: fetchLocationWhatsappCapability,
    enabled: !posUser && !!companyId,
    staleTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const { data: allLocations = [], isLoading: allLocationsLoading } = useQuery<Location[]>({
    // Keep companyId as a second array element for cache scoping (different companies
    // get separate cache entries), but do NOT embed it in the URL.
    // The server reads the company from the session (req.session.currentCompanyId).
    // Putting ?companyId=X in the URL triggers requireAuth's cross-company guard,
    // which compares it against resolveActiveCompanyId(req) — that returns
    // factoryCompanyId first, causing 403s for admin users who have been in factory mode.
    queryKey: companyId ? [API.locations.list.path, companyId] : [],
    queryFn: () => fetchCompanyLocations<Location>(),
    enabled: !posUser && !!companyId,
    staleTime: 5 * 60 * 1000,
  });

  const { data: posAssignedLocations = [], isLoading: posLocationsLoading } = useQuery<Location[]>({
    queryKey: posUser ? [PATHS.myLocations] : [],
    enabled: !!posUser,
  });

  const {
    data: allNegativeStock = [],
    isLoading: negativeStockLoading,
    isError: negativeStockError,
  } = useQuery<NegativeInventoryRow[]>({
    queryKey: companyId ? [PATHS.negativeInventory, companyId] : [],
    queryFn: () => fetchNegativeInventory<NegativeInventoryRow>(),
    // The overview needs the real negative-stock count; never render a made-up zero.
    enabled: !posUser && !!companyId && !selection.location && (selection.showNegativeStock || !selection.showAllStock),
    staleTime: 30000,
  });

  const { data: categoriesList = [] } = useQuery<StockCategory[]>({
    queryKey: companyId ? [PATHS.stockCategories, companyId] : [],
    queryFn: () => fetchStockCategories<StockCategory>(),
    enabled: !!companyId,
    staleTime: 5 * 60 * 1000,
  });

  return {
    locations: posUser ? posAssignedLocations : allLocations,
    locationsLoading: posUser ? posLocationsLoading : allLocationsLoading,
    categoriesList,
    canManageWhatsapp: !posUser && whatsappCapability?.canManage === true,
    negativeStock: { rows: allNegativeStock, loading: negativeStockLoading, error: negativeStockError },
  };
}
