import { PRODUCTION_REPORT_LISTS } from "./productionReportInvalidations";
import { warmLabelPrintIntent } from "@/lib/baleLabelWarmup";
import { balePrefix } from "@shared/baleArticleCodes";
import { useCompany } from "@/contexts/CompanyContext";
// Extracted from ./StockEntryTab.tsx to keep that module under the source-size cap.
import { submitStockEntry, printEntryResult, type StockEntryPrintWindows } from "./stockEntrySubmissionHelpers";
import { useRef } from "react";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { eligibleProductionPositions } from "./StockEntryProductionPositions";
import { MAX_ITEMS_PER_ENTRY, useStockEntryTabFormState } from "./useStockEntryTabFormState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";
import { useSaveAction } from "@/hooks/use-save-action";

export type UseStockEntryTabSubmissionOptions = Pick<
  Awaited<ReturnType<typeof useStockEntryTabFormState>>,
  | "baleProducts"
  | "cart"
  | "reviewDraft"
  | "entryDate"
  | "modeApiRequest"
  | "productionPositionByProduct"
  | "productionPositions"
  | "productionPositionsLoading"
  | "selectedCustomerId"
  | "selectedLocationId"
  | "selectedLogoId"
  | "setCart"
  | "setConfirmDialogOpen"
  | "setProductionPositionByProduct"
  | "toast"
  | "tr"
>;

const STOCK_ENTRY_LISTS = [["/api/factory/stock-entry/in-stock"], ...PRODUCTION_REPORT_LISTS];
/** Also change when received bales went straight into customer loadings. */
const PRIORITY_SCAN_LISTS = [
  ["/api/factory/customer-orders/loading-list/priority-scan-configs"],
  ["/api/factory/customer-orders/loading-list/priority-scan-route"],
  ["/api/factory/customer-orders/loading-list"],
];

export function useStockEntryTabSubmission({
  baleProducts,
  cart,
  reviewDraft,
  entryDate,
  modeApiRequest,
  productionPositionByProduct,
  productionPositions,
  productionPositionsLoading,
  selectedCustomerId,
  selectedLocationId,
  selectedLogoId,
  setCart,
  setConfirmDialogOpen,
  setProductionPositionByProduct,
  toast,
  tr,
}: UseStockEntryTabSubmissionOptions) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { selectedCompany } = useCompany();
  const totalKg = cart.reduce((sum, item) => sum + item.qty * item.weightPerBaleKg, 0);

  const handleConfirmClick = () =>
    confirmStockEntry({
      cart,
      selectedLocationId,
      productionPositionsLoading,
      productionPositions,
      productionPositionByProduct,
      entryDate,
      toast,
      tr,
      setConfirmDialogOpen,
    });

  const preOpenedWindowsRef = useRef<StockEntryPrintWindows | null>(null);

  const pendingRequest = useRef<string | null>(null);
  const stockEntryMutation = useSaveAction({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (pending?: boolean) => {
      if (OFFLINE_MODE_ENABLED && isKnownOffline()) throw new Error(t("factory-production.saveAnOfflineDraft"));
      if (reviewDraft.busy) throw new Error(t("factory-production.waitUntilTheDraft"));
      if (cart.length > MAX_ITEMS_PER_ENTRY) {
        throw new Error(tr("factory.stockEntry.baleLimit"));
      }
      // Connect QZ before saving the entry.
      warmLabelPrintIntent();
      const response = await submitStockEntry({
        pending,
        pendingRequest,
        modeApiRequest,
        selectedLocationId,
        cart,
        productionPositionByProduct,
        entryDate,
        selectedCustomerId,
        selectedLogoId,
      });
      return {
        data: await response.json(),
        defaultLogo: balePrefix(selectedCompany?.name) === "H&M" ? ("H&M" as const) : undefined,
      };
    },
    invalidate: ({ data }) => entryInvalidations(data),
    success: ({ data }) => {
      if (data.pending) return { title: t("factory-production.pendingSaved") };
      const allocated = Number(data.autoPrioritySummary?.allocated ?? 0);
      const leftInStock = Number(data.autoPrioritySummary?.leftInStock ?? data.bales.length - allocated);
      return {
        title: t("factory-production.stockEntryRecorded"),
        description:
          allocated > 0
            ? t("factory-production.baleSReceivedAutomatically", {
                count: String(data.bales.length),
                allocated: String(allocated),
                leftInStock: String(leftInStock),
              })
            : t("factory-production.baleSReceivedInto", { count: String(data.bales.length) }),
      };
    },
    onSaved: ({ data, defaultLogo }) => {
      printEntryResult({
        data,
        defaultLogo,
        cart,
        baleProducts,
        selectedLogoId,
        modeApiRequest,
        toast,
        preOpenedWindowsRef,
        pendingRequest,
      });
      setCart([]);
      setProductionPositionByProduct({});
      setConfirmDialogOpen(false);
      void reviewDraft.clearAfterPosting();
    },
    onFailed: () => {
      // Printing windows were opened before the asynchronous Stock Entry request.
      // Close them on failure instead of leaving two permanent about:blank tabs.
      const preOpened = preOpenedWindowsRef.current;
      preOpenedWindowsRef.current = null;
      if (preOpened?.a4 && !preOpened.a4.closed) preOpened.a4.close();
      if (preOpened?.sticker && !preOpened.sticker.closed) preOpened.sticker.close();
      if (preOpened?.pendingSticker && !preOpened.pendingSticker.closed) preOpened.pendingSticker.close();
    },
    errorTitle: t("factory-production.stockEntryFailedLabels"),
  });
  return {
    handleConfirmClick,
    preOpenedWindowsRef,
    stockEntryMutation,
    totalKg,
  };
}

function confirmStockEntry({
  cart,
  selectedLocationId,
  productionPositionsLoading,
  productionPositions,
  productionPositionByProduct,
  entryDate,
  toast,
  tr,
  setConfirmDialogOpen,
}: Pick<
  ReturnType<typeof useStockEntryTabFormState>,
  | "cart"
  | "selectedLocationId"
  | "productionPositionsLoading"
  | "productionPositions"
  | "productionPositionByProduct"
  | "entryDate"
  | "toast"
  | "tr"
  | "setConfirmDialogOpen"
>) {
  if (OFFLINE_MODE_ENABLED && isKnownOffline()) {
    toast({
      title: factoryProductionText("factory-production.connectionRequiredToPost"),
      description: factoryProductionText("factory-production.saveAnOfflineDraft2"),
    });
    return;
  }
  if (!selectedLocationId) {
    toast({
      title: factoryProductionText("factory-production.missingInformation"),
      description: factoryProductionText("factory-production.pleaseSelectAWarehouse"),
      variant: "destructive",
    });
    return;
  }
  if (cart.length === 0) {
    toast({
      title: factoryProductionText("factory-production.missingInformation"),
      description: factoryProductionText("factory-production.pleaseAddItemsTo"),
      variant: "destructive",
    });
    return;
  }
  if (cart.length > MAX_ITEMS_PER_ENTRY) {
    toast({
      title: tr("factory.stockEntry.baleLimitReached"),
      description: tr("factory.stockEntry.baleLimitReduceQuantity"),
      variant: "destructive",
    });
    return;
  }
  if (cart.some((item) => !!item.finalizedBy) && productionPositionsLoading) {
    toast({
      title: factoryProductionText("factory-production.productionPositionsAreStill"),
      description: factoryProductionText("factory-production.theWorkerToPosition"),
      variant: "destructive",
    });
    return;
  }
  if (!checkProductionPositions({ cart, productionPositions, productionPositionByProduct, entryDate, toast })) return;
  setConfirmDialogOpen(true);
}

function checkProductionPositions({
  cart,
  productionPositions,
  productionPositionByProduct,
  entryDate,
  toast,
}: Pick<
  ReturnType<typeof useStockEntryTabFormState>,
  "cart" | "productionPositions" | "productionPositionByProduct" | "entryDate" | "toast"
>) {
  for (const item of cart) {
    if (!item.finalizedBy) continue;
    const eligible = eligibleProductionPositions(productionPositions, item.finalizedBy);
    const selectedId = productionPositionByProduct[item.productId] ?? null;
    const selectedIsValid = selectedId != null && eligible.some((position) => position.id === selectedId);
    if (eligible.length > 1 && !selectedIsValid) {
      toast({
        title: factoryProductionText("factory-production.productionPositionRequired"),
        description: factoryProductionText("factory-production.isAssignedToA", { name: String(item.product.name) }),
        variant: "destructive",
      });
      return false;
    }
    if (selectedId != null && !selectedIsValid) {
      toast({
        title: factoryProductionText("factory-production.productionPositionChanged"),
        description: factoryProductionText("factory-production.theSavedPositionFor", {
          name: String(item.product.name),
          entryDate: String(entryDate),
        }),
        variant: "destructive",
      });
      return false;
    }
  }
  return true;
}

function entryInvalidations(data: {
  pending?: boolean;
  pendingBales?: unknown[];
  automaticPriorityModeEnabled?: boolean;
  autoPrioritySummary?: { allocated?: number };
}) {
  if (data.pending) return [["/api/factory/stock-entry/pending"], ...PRODUCTION_REPORT_LISTS];
  if (data.pendingBales?.length)
    return [...STOCK_ENTRY_LISTS, ...PRIORITY_SCAN_LISTS, ["/api/factory/stock-entry/pending"]];
  return data.automaticPriorityModeEnabled && Number(data.autoPrioritySummary?.allocated ?? 0) > 0
    ? [...STOCK_ENTRY_LISTS, ...PRIORITY_SCAN_LISTS]
    : STOCK_ENTRY_LISTS;
}
