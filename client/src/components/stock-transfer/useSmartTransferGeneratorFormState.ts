// Extracted from ./useSmartTransferGeneratorDialogState.ts
import { useSaveAction } from "@/hooks/use-save-action";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { type SmartPreviewOrderItem } from "./smartTransferPreviewUi";
import type {
  Location,
  LocationSummaryResponse,
  SmartPreviewLine,
  SmartPreviewResponse,
  StockItemLight,
  StockMeta,
} from "./smartTransferGeneratorTypes";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferCatalog } from "@/i18n/catalog/stock-transfer";

export interface SmartTransferGeneratorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImport: (payload: {
    destinationLocationId: number;
    sourceLocationIds: number[];
    orderItems: SmartPreviewOrderItem[];
  }) => void;
}

const SOURCE_STORAGE_KEY = "stockTransferOrder_selectedLocations";

export function makeClientId(line: { stockItemId: number; sourceLocationId: number }, index: number): string {
  return `${line.stockItemId}:${line.sourceLocationId}:${Date.now()}:${index}`;
}

export function numberValue(value: string, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** The suggested lines, worked out for one destination. */
function usePreviewState() {
  const [preview, setPreview] = useState<SmartPreviewResponse | null>(null);
  const [lines, setLines] = useState<SmartPreviewLine[]>([]);
  const [expandedLineIds, setExpandedLineIds] = useState<Set<string>>(new Set());
  const clearPreview = () => {
    setPreview(null);
    setLines([]);
    setExpandedLineIds(new Set());
  };
  return { preview, setPreview, lines, setLines, expandedLineIds, setExpandedLineIds, clearPreview };
}

export function useSmartTransferGeneratorFormState(open: SmartTransferGeneratorDialogProps["open"]) {
  const { t } = useModuleTranslation(stockTransferCatalog);
  const { toast } = useToast();
  const [destinationLocationId, setDestinationLocationId] = useState<number | null>(null);
  const [sourceLocationIds, setSourceLocationIds] = useState<number[]>([]);
  const [targetQuantity, setTargetQuantity] = useState(""); // empty = auto from sales data
  const [includeOtw, setIncludeOtw] = useState(true);
  const [targetCoverageDays, setTargetCoverageDays] = useState("21");
  const [stockGroupIds, setStockGroupIds] = useState<number[]>([]);
  const [categoryIds, setCategoryIds] = useState<number[]>([]);
  const previewState = usePreviewState();
  const { setPreview, setLines, setExpandedLineIds } = previewState;
  const [manualItemId, setManualItemId] = useState<number | null>(null);
  const [manualSourceId, setManualSourceId] = useState<number | null>(null);
  const [manualQuantity, setManualQuantity] = useState("1");

  const { data: locations = [] } = useQuery<Location[]>({
    queryKey: [API.locations.list.path, "smart-transfer-generator"],
    queryFn: async () => {
      const response = await apiRequest("GET", API.locations.list.path);
      return response.json();
    },
    enabled: open,
  });

  const { data: stockGroups = [] } = useQuery<StockMeta[]>({
    queryKey: [API.stockGroups.list.path, "smart-transfer-generator"],
    queryFn: async () => {
      const response = await apiRequest("GET", API.stockGroups.list.path);
      return response.json();
    },
    enabled: open,
  });

  const { data: categories = [] } = useQuery<StockMeta[]>({
    queryKey: ["/api/stock-categories", "smart-transfer-generator"],
    queryFn: async () => {
      const response = await apiRequest("GET", "/api/stock-categories");
      return response.json();
    },
    enabled: open,
  });

  const { data: stockItems = [] } = useQuery<StockItemLight[]>({
    queryKey: [API.stockItems.light.path, "smart-transfer-generator"],
    queryFn: async () => {
      const response = await apiRequest("GET", API.stockItems.light.path);
      return response.json();
    },
    enabled: open,
    staleTime: 10 * 60 * 1000,
  });

  const sortedSourceIds = useMemo(() => [...sourceLocationIds].sort((a, b) => a - b), [sourceLocationIds]);
  const { data: sourceSummary } = useQuery<LocationSummaryResponse>({
    queryKey: ["/api/location-summary", "smart-transfer-generator", sortedSourceIds.join(",")],
    queryFn: async () => {
      const params = new URLSearchParams({ locationIds: sortedSourceIds.join(",") });
      const response = await apiRequest("GET", `/api/location-summary?${params.toString()}`);
      return response.json();
    },
    enabled: open && sortedSourceIds.length > 0,
  });

  useEffect(() => {
    if (!open) return;
    try {
      const saved = localStorage.getItem(SOURCE_STORAGE_KEY);
      if (saved && sourceLocationIds.length === 0) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setSourceLocationIds(parsed.filter((id) => Number.isInteger(id)));
      }
    } catch {
      // Ignore an invalid saved selection.
    }
  }, [open, sourceLocationIds.length]);

  // Strip any IDs restored from localStorage that don't belong to the current
  // company's locations. This prevents cross-company stale IDs (e.g. IDs from
  // a previously selected company) from reaching the preview API.
  useEffect(() => {
    if (locations.length === 0) return;
    const validIds = new Set(locations.map((l) => l.id));
    setSourceLocationIds((current) => current.filter((id) => validIds.has(id)));
  }, [locations]);

  useEffect(() => {
    if (!destinationLocationId) return;
    setSourceLocationIds((current) => current.filter((id) => id !== destinationLocationId));
  }, [destinationLocationId]);

  const sourceNameById = useMemo(() => new Map(locations.map((location) => [location.id, location.name])), [locations]);
  const inventoryByItemSource = useMemo(
    () => buildInventoryByItemSource(sourceSummary, sourceLocationIds),
    [sourceSummary, sourceLocationIds]
  );

  const getInventory = (stockItemId: number, sourceLocationId: number) => {
    const current = inventoryByItemSource.get(`${stockItemId}:${sourceLocationId}`) ?? { quantity: 0, rate: 0 };
    return {
      currentStock: current.quantity,
      available: current.quantity,
      rate: current.rate,
    };
  };

  const previewMutation = useSaveAction({
    mutationFn: async () => {
      if (!destinationLocationId) throw new Error(t("stock-transfer.selectADestinationLocation"));
      if (sourceLocationIds.length === 0) throw new Error(t("stock-transfer.selectAtLeastOne"));
      // 0 = auto: server computes target from sum of calculated need per item
      const target = Math.floor(numberValue(targetQuantity, 0));

      const response = await apiRequest("POST", "/api/stock-transfers/smart-preview", {
        destinationLocationId,
        sourceLocationIds,
        targetQuantity: target,
        includeOtw,
        stockGroupIds,
        categoryIds,
        targetCoverageDays: Math.max(1, Math.floor(numberValue(targetCoverageDays, 21))),
      });
      return (await response.json()) as SmartPreviewResponse;
    },
    success: (result) => ({
      title: t("stock-transfer.previewGenerated"),
      description: t("stock-transfer.ofBalesSuggestedAcross", {
        achievedQuantity: result.achievedQuantity,
        targetQuantity: result.targetQuantity,
        count: String(result.lines.length),
      }),
    }),
    onSaved: (result) => {
      setPreview(result);
      setLines(
        result.lines.map((line, index) => ({
          ...line,
          clientId: makeClientId(line, index),
        }))
      );
      setExpandedLineIds(new Set());
    },
    errorTitle: t("stock-transfer.couldNotGeneratePreview"),
  });
  return {
    toast,
    destinationLocationId,
    setDestinationLocationId,
    sourceLocationIds,
    setSourceLocationIds,
    targetQuantity,
    setTargetQuantity,
    includeOtw,
    setIncludeOtw,
    targetCoverageDays,
    setTargetCoverageDays,
    stockGroupIds,
    setStockGroupIds,
    categoryIds,
    setCategoryIds,
    ...previewState,
    manualItemId,
    setManualItemId,
    manualSourceId,
    setManualSourceId,
    manualQuantity,
    setManualQuantity,
    locations,
    stockGroups,
    categories,
    stockItems,
    sourceNameById,
    getInventory,
    previewMutation,
  };
}

function buildInventoryByItemSource(sourceSummary: LocationSummaryResponse | undefined, sourceLocationIds: number[]) {
  const result = new Map<string, { quantity: number; rate: number }>();
  for (const group of sourceSummary?.stockGroups ?? []) {
    for (const item of group.items) {
      for (const sourceId of sourceLocationIds) {
        const data = item.locationData[sourceId];
        if (!data) continue;
        result.set(`${item.id}:${sourceId}`, {
          quantity: Math.max(0, Math.floor(Number(data.quantity) || 0)),
          rate: Number(data.rate) || 0,
        });
      }
    }
  }
  return result;
}
