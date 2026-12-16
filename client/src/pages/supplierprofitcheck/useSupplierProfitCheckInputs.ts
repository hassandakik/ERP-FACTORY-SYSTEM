// Extracted from ./useSupplierProfitCheckState.ts
import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { PeriodFilterValue } from "@/components/ui/period-filter";
import { apiRequest } from "@/lib/queryClient";
import type { AnalysisRow, ColVisibility, LocationGroup, OtwContainer } from "./types";
import { loadColVisibility } from "./utils";
import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { QueryClient } from "@tanstack/query-core";
import type { useSupplierProfitCheckContext } from "./useSupplierProfitCheckContext";
import { API } from "@/lib/api/endpoints";

export type ProfitSourceType = "all" | "proforma" | "otw_containers";

// Stable empty default for the analysis rows. A `= []` default is a new array
// on every render while the analyze query is disabled (no supplier chosen),
// and the effect that seeds quantities from `rows` then replaced qtyMap with a
// new {} each time — re-rendering the page forever as soon as it opened.
const NO_ANALYSIS_ROWS: AnalysisRow[] = [];

export type SellPriceSource = "avg" | "location_group";

export interface SupplierOption {
  id: number;
  code?: string | null;
  legalName?: string | null;
  legal_name?: string | null;
  stockGroupId?: number | null;
}

export interface StockGroupOption {
  id: number;
  name: string;
}

export interface ProformaOption {
  id: number;
  reference: string;
}

export interface ImportedPriceRow {
  code: string;
  costPrice?: number;
  sellPrice?: number;
  qty?: number;
}

export interface ImportPreview {
  rows: AnalysisRow[];
  notFound: string[];
}

export interface SaveProformaResult {
  id: number;
  reference: string;
}

interface OverrideRow {
  stockItemId: number;
  poPrice: string;
  avgPrice: string;
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function useSupplierProfitCheckInputs(
  { toast }: Pick<ReturnType<typeof useSupplierProfitCheckContext>, "toast">,
  companyId: number | undefined,
  supplierId: string,
  recordChanges: ExistingRecordChangeAccess,
  queryClient: QueryClient,
  sourceType: ProfitSourceType,
  proformaId: string,
  otwContainerIds: number[],
  periodFilter: PeriodFilterValue,
  sellPriceSource: SellPriceSource,
  selectedLocationId: string
) {
  const [manualPoPrices, setManualPoPrices] = useState<Record<number, string>>({});
  const [manualAvgPrices, setManualAvgPrices] = useState<Record<number, string>>({});
  const [freight, setFreight] = useState("");
  const [duties, setDuties] = useState("");
  const [otherCharges, setOtherCharges] = useState("");
  const [surcharge, setSurcharge] = useState("");
  const [colVisibility, setColVisibility] = useState<ColVisibility>(loadColVisibility);
  const [showColPicker, setShowColPicker] = useState(false);
  const [showStatusPicker, setShowStatusPicker] = useState(false);
  const [qtyMap, setQtyMap] = useState<Record<number, string>>({});
  const [search, setSearch] = useState("");
  const [activeStatuses, setActiveStatuses] = useState<string[]>([]);
  const [savedProforma, setSavedProforma] = useState<SaveProformaResult | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [proformaRef, setProformaRef] = useState("");
  const [proformaNotes, setProformaNotes] = useState("");
  const [showAddItemDialog, setShowAddItemDialog] = useState(false);
  const [newItemCode, setNewItemCode] = useState("");
  const [newItemName, setNewItemName] = useState("");
  const [newItemGroupId, setNewItemGroupId] = useState("");
  const [newItemDubaiPrice, setNewItemDubaiPrice] = useState("");
  const [newItemAvgSell, setNewItemAvgSell] = useState("");
  const [autosaveStatus, setAutosaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [qtyVersion, setQtyVersion] = useState(0);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [importedRows, setImportedRows] = useState<AnalysisRow[]>([]);
  const [importParsed, setImportParsed] = useState<ImportedPriceRow[]>([]);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importLoading, setImportLoading] = useState(false);
  const importFileRef = useRef<HTMLInputElement>(null);

  const { data: suppliers = [] } = useQuery<SupplierOption[]>({
    queryKey: ["/api/suppliers-all-spc"],
    queryFn: async () => {
      const response = await fetch(API.suppliers.list.path, { credentials: "include" });
      return response.ok ? ((await response.json()) as SupplierOption[]) : [];
    },
    staleTime: 5 * 60 * 1000,
  });

  const { data: stockGroups = [] } = useQuery<StockGroupOption[]>({
    queryKey: [API.stockGroups.list.path, companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const response = await fetch(`/api/stock-groups?companyId=${companyId}`, { credentials: "include" });
      return response.ok ? ((await response.json()) as StockGroupOption[]) : [];
    },
  });

  const selectedSupplier = suppliers.find((supplier) => String(supplier.id) === supplierId);

  const linkStockGroupMutation = useMutation({
    mutationFn: async (stockGroupId: number | null) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await apiRequest("PATCH", `/api/suppliers/${supplierId}/stock-group`, { stockGroupId });
      return response.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.suppliers.list.path, companyId] });
      toast({ title: "Supplier stock group updated" });
    },
    onError: (error: unknown) =>
      toast({
        title: "Failed to update",
        description: errorMessage(error, "Failed to update"),
        variant: "destructive",
      }),
  });

  const { data: proformas = [] } = useQuery<ProformaOption[]>({
    queryKey: [API.suppliers.list.path, supplierId, "proformas"],
    enabled: !!supplierId && sourceType === "proforma",
    queryFn: async () => {
      const response = await fetch(`/api/suppliers/${supplierId}/proformas`, { credentials: "include" });
      return response.ok ? ((await response.json()) as ProformaOption[]) : [];
    },
  });

  const { data: locationGroups = [] } = useQuery<LocationGroup[]>({
    queryKey: ["/api/supplier-profit-check/location-groups", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const response = await fetch("/api/supplier-profit-check/location-groups", { credentials: "include" });
      return response.ok ? ((await response.json()) as LocationGroup[]) : [];
    },
  });

  const { data: otwContainers = [], isLoading: isLoadingOtw } = useQuery<OtwContainer[]>({
    queryKey: ["/api/supplier-profit-check/otw-containers", supplierId],
    enabled: !!supplierId && sourceType === "otw_containers",
    queryFn: async () => {
      const response = await fetch(`/api/supplier-profit-check/otw-containers?supplierId=${supplierId}`, {
        credentials: "include",
      });
      return response.ok ? ((await response.json()) as OtwContainer[]) : [];
    },
  });

  const queryEnabled =
    !!supplierId &&
    (sourceType === "all" ||
      (sourceType === "proforma" && !!proformaId) ||
      (sourceType === "otw_containers" && otwContainerIds.length > 0));
  const { data: rows = NO_ANALYSIS_ROWS, isLoading } = useQuery<AnalysisRow[]>({
    queryKey: [
      "/api/supplier-profit-check/analyze",
      supplierId,
      periodFilter.fromDate,
      periodFilter.toDate,
      sourceType,
      proformaId,
      otwContainerIds,
      sellPriceSource,
      selectedLocationId,
    ],
    enabled: queryEnabled,
    queryFn: async () => {
      const response = await apiRequest("POST", "/api/supplier-profit-check/analyze", {
        supplierId: Number(supplierId),
        fromDate: periodFilter.fromDate,
        toDate: periodFilter.toDate,
        sourceType,
        proformaId: proformaId ? Number(proformaId) : undefined,
        containerIds: sourceType === "otw_containers" ? otwContainerIds : undefined,
        sellPriceSource,
        locationId: sellPriceSource === "location_group" && selectedLocationId ? Number(selectedLocationId) : undefined,
      });
      return (await response.json()) as AnalysisRow[];
    },
  });

  const { data: overridesData } = useQuery<OverrideRow[]>({
    queryKey: ["/api/supplier-profit-check/po-overrides", supplierId],
    enabled: !!supplierId,
    queryFn: async () => {
      const response = await apiRequest("GET", `/api/supplier-profit-check/po-overrides?supplierId=${supplierId}`);
      return (await response.json()) as OverrideRow[];
    },
  });
  return {
    manualPoPrices,
    setManualPoPrices,
    manualAvgPrices,
    setManualAvgPrices,
    freight,
    setFreight,
    duties,
    setDuties,
    otherCharges,
    setOtherCharges,
    surcharge,
    setSurcharge,
    colVisibility,
    setColVisibility,
    showColPicker,
    setShowColPicker,
    showStatusPicker,
    setShowStatusPicker,
    qtyMap,
    setQtyMap,
    search,
    setSearch,
    activeStatuses,
    setActiveStatuses,
    savedProforma,
    setSavedProforma,
    showConfirmModal,
    setShowConfirmModal,
    isSaving,
    setIsSaving,
    proformaRef,
    setProformaRef,
    proformaNotes,
    setProformaNotes,
    showAddItemDialog,
    setShowAddItemDialog,
    newItemCode,
    setNewItemCode,
    newItemName,
    setNewItemName,
    newItemGroupId,
    setNewItemGroupId,
    newItemDubaiPrice,
    setNewItemDubaiPrice,
    newItemAvgSell,
    setNewItemAvgSell,
    autosaveStatus,
    setAutosaveStatus,
    qtyVersion,
    setQtyVersion,
    autosaveTimerRef,
    showImportDialog,
    setShowImportDialog,
    importedRows,
    setImportedRows,
    importParsed,
    setImportParsed,
    importPreview,
    setImportPreview,
    importLoading,
    setImportLoading,
    importFileRef,
    suppliers,
    stockGroups,
    selectedSupplier,
    linkStockGroupMutation,
    proformas,
    locationGroups,
    otwContainers,
    isLoadingOtw,
    queryEnabled,
    rows,
    isLoading,
    overridesData,
  };
}
