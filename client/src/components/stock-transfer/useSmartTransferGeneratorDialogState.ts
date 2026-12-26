// Extracted from ./SmartTransferGeneratorDialog.tsx to keep that module under the source-size cap.
import { mergeSmartPreviewLines, validateSmartPreviewLines } from "./smartTransferPreviewUi";
import type { PerformanceClassification, SmartPreviewLine } from "./smartTransferGeneratorTypes";
import {
  useSmartTransferGeneratorFormState,
  makeClientId,
  numberValue,
  type SmartTransferGeneratorDialogProps,
} from "./useSmartTransferGeneratorFormState";
import { stockTransferText as t } from "@/i18n/catalog/stock-transfer";
export type { SmartTransferGeneratorDialogProps } from "./useSmartTransferGeneratorFormState";

export function classificationBadge(classification: PerformanceClassification): string {
  switch (classification) {
    case "strong_seller":
      return "border-success-soft-border bg-success-soft text-success-soft-foreground";
    case "good_seller":
      return "border-success-soft-border bg-success-soft text-success-soft-foreground";
    case "normal_seller":
      return "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-300";
    case "slow_seller":
      return "border-warning-soft-border bg-warning-soft text-warning-soft-foreground";
    case "overstocked":
    case "no_recent_sales":
    default:
      return "border-border bg-muted text-foreground";
  }
}

/** Another destination starts over: the suggested lines were worked out for the old one. */
const destinationChanger =
  (form: ReturnType<typeof useSmartTransferGeneratorFormState>) => (destinationLocationId: number) => {
    if (form.previewMutation.isPending || destinationLocationId === form.destinationLocationId) return;
    form.setDestinationLocationId(destinationLocationId);
    form.clearPreview();
  };

export function useSmartTransferGeneratorDialogState({
  open,
  onOpenChange,
  onImport,
}: SmartTransferGeneratorDialogProps) {
  const smartTransferGeneratorFormState = useSmartTransferGeneratorFormState(open);
  const {
    toast,
    destinationLocationId,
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
    preview,
    lines,
    setLines,
    expandedLineIds,
    setExpandedLineIds,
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
  } = smartTransferGeneratorFormState;

  const changeDestination = destinationChanger(smartTransferGeneratorFormState);
  const toggleSource = (id: number) => {
    if (id === destinationLocationId) return;
    setSourceLocationIds((current) =>
      current.includes(id) ? current.filter((sourceId) => sourceId !== id) : [...current, id]
    );
  };

  const updateLineQuantity = (clientId: string, value: string) => {
    const quantity = Math.max(0, Math.floor(numberValue(value, 0)));
    setLines((current) =>
      current.map((line) => (line.clientId === clientId ? { ...line, suggestedQuantity: quantity } : line))
    );
  };

  const updateLineSource = (clientId: string, sourceLocationId: number) => {
    const sourceLocationName = sourceNameById.get(sourceLocationId) ?? `Location #${sourceLocationId}`;
    setLines((current) =>
      current.map((line) => {
        if (line.clientId !== clientId) return line;
        const inventory = getInventory(line.stockItemId, sourceLocationId);
        return {
          ...line,
          sourceLocationId,
          sourceLocationName,
          availableAtSource: inventory.available,
          sourceCurrentStock: inventory.currentStock,
          // Manual source override carries no auto-computed local-sales reserve
          // (that value is only produced server-side from sales history), so
          // reserve 0 here rather than referencing an undefined `reserveQty`.
          sourceReserveQty: 0,
          sourceAverageRate: inventory.rate,
          suggestedQuantity: Math.min(line.suggestedQuantity, inventory.available),
          reason: t("stock-transfer.sourceChangedManuallyTo", { reason: line.reason, sourceLocationName }),
        };
      })
    );
  };

  const addManualLine = () => {
    if (!manualItemId || !manualSourceId) {
      toast({ title: t("stock-transfer.selectItemSource"), variant: "destructive" });
      return;
    }
    const item = stockItems.find((candidate) => candidate.id === manualItemId);
    const sourceName = sourceNameById.get(manualSourceId);
    if (!item || !sourceName) return;
    const inventory = getInventory(manualItemId, manualSourceId);
    const quantity = Math.max(0, Math.floor(numberValue(manualQuantity, 0)));
    if (quantity <= 0 || quantity > inventory.available) {
      toast({
        title: t("stock-transfer.invalidQuantity"),
        description: t("stock-transfer.availableAfter", { available: inventory.available }),
        variant: "destructive",
      });
      return;
    }

    setLines((current) => {
      const existing = current.find(
        (line) => line.stockItemId === manualItemId && line.sourceLocationId === manualSourceId
      );
      if (existing) {
        return current.map((line) =>
          line.clientId === existing.clientId
            ? { ...line, suggestedQuantity: Math.min(inventory.available, line.suggestedQuantity + quantity) }
            : line
        );
      }
      const line: SmartPreviewLine = {
        clientId: makeClientId({ stockItemId: item.id, sourceLocationId: manualSourceId }, current.length),
        manual: true,
        stockItemId: item.id,
        stockItemName: item.name,
        stockItemCode: item.code,
        uom: item.uom,
        stockGroupId: null,
        categoryId: null,
        sourceLocationId: manualSourceId,
        sourceLocationName: sourceName,
        availableAtSource: inventory.available,
        sourceCurrentStock: inventory.currentStock,
        // Manually added line has no server-computed local-sales reserve; use 0
        // rather than referencing an undefined `reserveQty`.
        sourceReserveQty: 0,
        sourceAverageRate: inventory.rate,
        destinationStock: 0,
        otwQty: 0,
        effectiveDestinationStock: 0,
        olderTransferQty: 0,
        newerTransferQty: 0,
        salesAfterOlderTransfer: 0,
        salesAfterNewerTransfer: 0,
        totalSalesSinceOlderTransfer: 0,
        olderSellThroughPercentage: 0,
        newerSellThroughPercentage: 0,
        overallSellThroughPercentage: 0,
        averageSalesPerDay: 0,
        latestSalesPerDay: 0,
        estimatedDaysOfStockRemaining: null,
        classification: "normal_seller",
        classificationLabel: t("stock-transfer.manualItem"),
        suggestedQuantity: quantity,
        itemSuggestedTotal: quantity,
        calculatedNeed: quantity,
        confidence: 0.5,
        reason: "Added manually after reviewing the generated preview.",
      };
      return [...current, line];
    });
    setManualItemId(null);
    setManualQuantity("1");
  };

  const editedTotal = lines.reduce((sum, line) => sum + Math.max(0, line.suggestedQuantity), 0);
  const target = Math.max(0, Math.floor(numberValue(targetQuantity, 0)));
  const editedShortfall = Math.max(0, target - editedTotal);
  const validationErrors = validateSmartPreviewLines(lines);

  const importPreview = () => {
    if (!destinationLocationId) return;
    if (validationErrors.length > 0) {
      toast({ title: t("stock-transfer.fixPreviewErrors"), description: validationErrors[0], variant: "destructive" });
      return;
    }
    const orderItems = mergeSmartPreviewLines(lines);
    if (orderItems.length === 0) {
      toast({ title: t("stock-transfer.previewEmpty"), variant: "destructive" });
      return;
    }
    onImport({ destinationLocationId, sourceLocationIds, orderItems });
  };
  return {
    addManualLine,
    categories,
    categoryIds,
    destinationLocationId,
    editedShortfall,
    editedTotal,
    expandedLineIds,
    getInventory,
    importPreview,
    includeOtw,
    lines,
    locations,
    manualItemId,
    manualQuantity,
    manualSourceId,
    onOpenChange,
    open,
    preview,
    previewMutation,
    setCategoryIds,
    changeDestination,
    setExpandedLineIds,
    setIncludeOtw,
    setLines,
    setManualItemId,
    setManualQuantity,
    setManualSourceId,
    setStockGroupIds,
    setTargetCoverageDays,
    setTargetQuantity,
    sourceLocationIds,
    sourceNameById,
    stockGroupIds,
    stockGroups,
    stockItems,
    target,
    targetCoverageDays,
    targetQuantity,
    toggleSource,
    updateLineQuantity,
    updateLineSource,
    validationErrors,
  };
}
