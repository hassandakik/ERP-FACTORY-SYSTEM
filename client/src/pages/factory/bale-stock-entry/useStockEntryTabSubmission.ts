import { balePrefix } from "@shared/baleArticleCodes";
import { useCompany } from "@/contexts/CompanyContext";
// Extracted from ./StockEntryTab.tsx to keep that module under the source-size cap.
import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import type { LabelData } from "@/lib/labelHtml";
import { printLabels } from "./StockEntryPrinting";
import { eligibleProductionPositions } from "./StockEntryProductionPositions";
import { MAX_ITEMS_PER_ENTRY, useStockEntryTabFormState } from "./useStockEntryTabFormState";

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
}: Pick<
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
>) {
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

  const [designPickerOpen, setDesignPickerOpen] = useState(false);
  const [pendingPrintLabels, setPendingPrintLabels] = useState<LabelData[] | null>(null);
  const preOpenedWindowsRef = useRef<{ a4: Window | null; sticker: Window | null } | null>(null);

  const stockEntryMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async () => {
      if (OFFLINE_MODE_ENABLED && isKnownOffline())
        throw new Error("Save an offline draft instead of posting production without a connection.");
      if (reviewDraft.busy) throw new Error("Wait until the draft operation finishes.");
      if (cart.length > MAX_ITEMS_PER_ENTRY) {
        throw new Error(tr("factory.stockEntry.baleLimit"));
      }
      const response = await modeApiRequest("POST", "/api/factory/stock-entry", {
        erpLocationId: parseInt(selectedLocationId),
        items: cart.map((item) => ({
          productId: item.productId,
          qty: item.qty,
          weightPerBaleKg: item.weightPerBaleKg,
          finalizedBy: item.finalizedBy,
          productionPositionId: productionPositionByProduct[item.productId] ?? null,
        })),
        entryDate,
        customerId: selectedCustomerId !== "none" ? parseInt(selectedCustomerId) : null,
        logoId: selectedLogoId,
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || "Failed to record stock entry");
      }
      return {
        data: await response.json(),
        defaultLogo: balePrefix(selectedCompany?.name) === "H&M" ? ("H&M" as const) : undefined,
      };
    },
    onSuccess: ({ data, defaultLogo }) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/stock-entry/in-stock"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/bales/daily-summary"] });
      const allocated = Number(data.autoPrioritySummary?.allocated ?? 0);
      const leftInStock = Number(data.autoPrioritySummary?.leftInStock ?? data.bales.length - allocated);
      toast({
        title: "Stock Entry Recorded",
        description:
          allocated > 0
            ? `${data.bales.length} bale(s) received; ${allocated} automatically loaded, ${leftInStock} kept unallocated in stock.`
            : `${data.bales.length} bale(s) received into inventory; no automatic loading required.`,
      });
      if (data.automaticPriorityModeEnabled && allocated > 0) {
        void queryClient.invalidateQueries({
          queryKey: ["/api/factory/customer-orders/loading-list/priority-scan-configs"],
        });
        void queryClient.invalidateQueries({
          queryKey: ["/api/factory/customer-orders/loading-list/priority-scan-route"],
        });
        void queryClient.invalidateQueries({ queryKey: ["/api/factory/customer-orders/loading-list"] });
      }
      void printLabels(
        data.bales,
        cart,
        baleProducts,
        selectedLogoId,
        modeApiRequest,
        toast,
        preOpenedWindowsRef,
        data.autoPriorityAllocations ?? [],
        data.automaticPriorityModeEnabled === true,
        defaultLogo
      );
      setCart([]);
      setProductionPositionByProduct({});
      setConfirmDialogOpen(false);
      void reviewDraft.clearAfterPosting();
    },
    onError: (error: Error) => {
      // Printing windows were opened before the asynchronous Stock Entry request.
      // Close them on failure instead of leaving two permanent about:blank tabs.
      const preOpened = preOpenedWindowsRef.current;
      preOpenedWindowsRef.current = null;
      if (preOpened?.a4 && !preOpened.a4.closed) preOpened.a4.close();
      if (preOpened?.sticker && !preOpened.sticker.closed) preOpened.sticker.close();
      toast({ title: "Stock Entry failed — labels not printed", description: error.message, variant: "destructive" });
    },
  });
  return {
    designPickerOpen,
    handleConfirmClick,
    pendingPrintLabels,
    preOpenedWindowsRef,
    setDesignPickerOpen,
    setPendingPrintLabels,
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
      title: "Connection required to post production",
      description:
        "Save an offline draft. Restore it and review live costs, worker assignments and labels when connected.",
    });
    return;
  }
  if (!selectedLocationId) {
    toast({
      title: "Missing information",
      description: "Please select a warehouse location",
      variant: "destructive",
    });
    return;
  }
  if (cart.length === 0) {
    toast({ title: "Missing information", description: "Please add items to the cart", variant: "destructive" });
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
      title: "Production positions are still loading",
      description: "The worker-to-position assignments must be loaded before Stock Entry can be saved.",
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
        title: "Production Position required",
        description: `${item.product.name} is assigned to a worker who belongs to multiple production positions. Choose the correct position first.`,
        variant: "destructive",
      });
      return false;
    }
    if (selectedId != null && !selectedIsValid) {
      toast({
        title: "Production Position changed",
        description: `The saved position for ${item.product.name} is no longer valid on ${entryDate}. Choose it again.`,
        variant: "destructive",
      });
      return false;
    }
  }
  return true;
}
