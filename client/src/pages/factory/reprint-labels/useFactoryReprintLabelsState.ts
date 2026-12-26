import { useOptionalCompany } from "@/contexts/CompanyContext";
// Extracted from ./FactoryReprintLabels.tsx to keep that module under the source-size cap.
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import type { LabelData } from "@/lib/labelHtml";
import { useLabelDesignColors } from "@/hooks/useLabelDesignColors";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import {
  createOpenBrowserPrint,
  filterReprintBales,
  reprintSelectedBales,
  uniqueBaleArticleCodes,
  type ReprintBaleRow,
  type ReprintLocation,
} from "./factoryReprintLabelsPrinting";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

function useReprintFilterState() {
  const [selectedLocationId, setSelectedLocationId] = useState<string>("");
  const [search, setSearch] = useState("");
  const [articleCodeFilters, setArticleCodeFilters] = useState<Set<string>>(new Set());
  const [articleCodeSearch, setArticleCodeSearch] = useState("");
  const [articlePickerOpen, setArticlePickerOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  return {
    selectedLocationId,
    setSelectedLocationId,
    search,
    setSearch,
    articleCodeFilters,
    setArticleCodeFilters,
    articleCodeSearch,
    setArticleCodeSearch,
    articlePickerOpen,
    setArticlePickerOpen,
    selectedIds,
    setSelectedIds,
  };
}

function useReprintBales(selectedLocationId: string) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const { data: locations = [], isLoading: locationsLoading } = useQuery<ReprintLocation[]>({
    queryKey: [API.locations.list.path],
  });
  const {
    data: balesData = [],
    isLoading: balesLoading,
    isError: balesError,
    refetch: refetchBales,
  } = useQuery<ReprintBaleRow[]>({
    queryKey: [API.factory.bales.path, selectedLocationId],
    queryFn: async () => {
      if (!selectedLocationId) return [];
      const res = await fetch(`/api/factory/bales?locationId=${selectedLocationId}&status=IN_STOCK`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(t("factory-stock.failedToFetchBales"));
      return res.json();
    },
    enabled: !!selectedLocationId,
  });
  return { locations, locationsLoading, balesData, balesLoading, balesError, refetchBales };
}

function baleSelectionActions(setSelectedIds: Dispatch<SetStateAction<Set<number>>>, filteredBales: ReprintBaleRow[]) {
  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    setSelectedIds(new Set(filteredBales.map((r) => r.bale.id)));
  };

  const deselectAll = () => {
    setSelectedIds(new Set());
  };
  return { toggleSelect, selectAll, deselectAll };
}

export function useFactoryReprintLabelsState() {
  const { toast } = useToast();
  const { colors } = useLabelDesignColors(true);
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  // Each reprint is recorded against the bale, so read-only roles cannot reprint.
  const recordChanges = useExistingRecordChangeAccess();

  const filterState = useReprintFilterState();
  const { selectedLocationId, search, articleCodeFilters, selectedIds } = filterState;

  const [designPickerOpen, setDesignPickerOpen] = useState(false);
  const [pendingLabels, setPendingLabels] = useState<LabelData[]>([]);

  const bales = useReprintBales(selectedLocationId);
  const { locations, balesData } = bales;

  const uniqueArticleCodes = useMemo(() => uniqueBaleArticleCodes(balesData), [balesData]);

  const filteredBales = useMemo(() => {
    return filterReprintBales(balesData, search, articleCodeFilters);
  }, [balesData, search, articleCodeFilters]);

  // Only ticked bales the filter still shows are counted and printed.
  const printableIds = useMemo(
    () => new Set(filteredBales.filter((row) => selectedIds.has(row.bale.id)).map((row) => row.bale.id)),
    [filteredBales, selectedIds]
  );

  const selectedLocation = locations.find((l) => String(l.id) === selectedLocationId);

  const companyName = useOptionalCompany()?.selectedCompany?.name;
  const openBrowserPrint = createOpenBrowserPrint(
    toast,
    (labels) => {
      setPendingLabels(labels);
      setDesignPickerOpen(true);
    },
    companyName
  );

  const handlePrint = async () => {
    if (!recordChanges.allowed) return;
    const rowsToPrint = filteredBales.filter((r) => printableIds.has(r.bale.id));
    await reprintSelectedBales({ rowsToPrint, modeApiRequest, toast, openBrowserPrint, companyName });
  };

  const allFilteredSelected = filteredBales.length > 0 && printableIds.size === filteredBales.length;
  return {
    ...bales,
    ...filterState,
    ...baleSelectionActions(filterState.setSelectedIds, filteredBales),
    allFilteredSelected,
    colors,
    designPickerOpen,
    filteredBales,
    handlePrint,
    openBrowserPrint,
    pendingLabels,
    recordChanges,
    selectedIds: printableIds,
    selectedLocation,
    setDesignPickerOpen,
    uniqueArticleCodes,
  };
}
