import { requiresColorLabelPrinting } from "@/lib/labelPrintBranding";
import { useOptionalCompany } from "@/contexts/CompanyContext";
import { needsFactoryBaleBannerPicker, withGermanGoodsBaleBrand } from "@/lib/germanGoodsBaleLabels";
// Extracted from ./useBalesHistoryModel.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { getErrorDetails } from "@shared/errorUtils";
import { useMutation } from "@tanstack/react-query";
import { keyStartsWith, queryClient } from "@/lib/queryClient";
import { isZebraMode, printRawZpl } from "@/lib/zebraPrint";
import { buildZplBatch } from "@/lib/zplBuilder";
import { getPaperFormat } from "@/components/LabelPrintSettings";
import { type A4DesignColor, type LabelData, prefetchBannersForPrint } from "@/lib/labelHtml";
import { printLabelSheets } from "@/lib/labelPrintWindows";
import type { BaleRow } from "./useBalesHistoryModelTypes";
import { useBalesHistoryDataModel } from "./useBalesHistoryDataModel";
import { useBalesHistoryBulkMutations } from "./useBalesHistoryBulkMutations";
import { formatNumber } from "@/lib/format/numbers";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useBalesHistoryRowActions({
  editingNameValue,
  modeApiRequest,
  nameInputRef,
  recordChanges,
  selectedIds,
  setAuthError,
  setDesignPickerOpen,
  setEditingNameId,
  setEditingNameValue,
  setImportingNames,
  setPendingReprintLabels,
  setReimporting,
  setRemoveDialogOpen,
  setRepackConfirm,
  setReturnToStockBale,
  setSelectedIds,
  toast,
  updateProductName,
  wrapAdminAction,
}: Pick<
  Awaited<ReturnType<typeof useBalesHistoryDataModel>>,
  | "editingNameValue"
  | "modeApiRequest"
  | "nameInputRef"
  | "recordChanges"
  | "selectedIds"
  | "setAuthError"
  | "setDesignPickerOpen"
  | "setEditingNameId"
  | "setEditingNameValue"
  | "setImportingNames"
  | "setPendingReprintLabels"
  | "setReimporting"
  | "setRemoveDialogOpen"
  | "setRepackConfirm"
  | "setReturnToStockBale"
  | "setSelectedIds"
  | "toast"
  | "updateProductName"
  | "wrapAdminAction"
>) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const returnToStockMutation = useMutation({
    mutationFn: async (baleId: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await modeApiRequest("POST", `/api/factory/bales/${baleId}/return-to-stock`, {});
      return res.json();
    },
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      void queryClient.invalidateQueries({ predicate: keyStartsWith(API.factory.customerOrders.path) });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/customer-balances"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.daybook.path] });
      setReturnToStockBale(null);
      const invoiceMsg = data.invoiceNumber
        ? ` ${t("factory-stock.invoiceUpdatedTo", { invoice: data.invoiceNumber, total: `$${formatNumber(parseFloat(data.newGrandTotal || "0"), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` })}`
        : "";
      toast({
        title: t("factory-stock.baleReturnedToStock"),
        description: t("factory-stock.baleRemovedFromOrder", { invoiceMsg: String(invoiceMsg) }),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-stock.removeFailed") }),
  });

  const repackBale = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      return await modeApiRequest("POST", `/api/factory/bales/${id}/repack`, {});
    },
    onSuccess: async (response) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      setRepackConfirm(null);
      const data = await response.json();
      toast({
        title: t("factory-stock.baleRepacked"),
        description: t("factory-stock.newReference", { newRefNum: String(data.newRefNum) }),
      });

      const label: LabelData = {
        referenceNumber: data.newBale.referenceNumber || data.newRefNum,
        articleCode: data.newBale.articleCode || data.newBale.category || "",
        pieces: data.newBale.quantity || 1,
        approxWeightKg: data.newBale.weightKg || "0",
        productName: data.newBale.productName || data.newBale.category || "",
      };
      openBrowserReprint([label]);
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({ title: t("factory-stock.errorRepackingBale"), description: error.message, variant: "destructive" });
      setRepackConfirm(null);
    },
  });

  const { removeMutation, bulkUpdateNamesMutation, reimportMutation } = useBalesHistoryBulkMutations({
    modeApiRequest,
    recordChanges,
    setAuthError,
    setImportingNames,
    setReimporting,
    setRemoveDialogOpen,
    setSelectedIds,
    toast,
  });

  const startEditName = (baleId: number, currentName: string) => {
    if (!recordChanges.allowed) return;
    setEditingNameId(baleId);
    setEditingNameValue(currentName);
    setTimeout(() => nameInputRef.current?.focus(), 50);
  };

  const saveEditName = (baleId: number) => {
    if (editingNameValue.trim()) {
      wrapAdminAction(
        () => updateProductName.mutate({ id: baleId, name: editingNameValue.trim() }),
        t("factory-stock.updateBaleName")
      );
    } else {
      setEditingNameId(null);
    }
  };

  const toggleSelect = (id: number) => {
    if (!recordChanges.allowed) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = (filteredItems: BaleRow[]) => {
    if (!recordChanges.allowed) return;
    const filteredIds = filteredItems.map((r) => r.bale.id);
    const allSelected = filteredIds.every((id: number) => selectedIds.has(id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredIds));
    }
  };
  const handleReprint = async (baleRow: BaleRow) => {
    if (!recordChanges.allowed) return;
    const resolveLabel = createResolveLabel({ baleRow });
    const [label]: LabelData[] = withGermanGoodsBaleBrand([resolveLabel()], companyName);

    try {
      const response = await modeApiRequest("POST", "/api/bale-label-prints/reprint", { baleId: baleRow.bale.id });
      const result = (await response.json()) as {
        priorityAllocation?: { color: string; orderId: number; priority: number } | null;
      };
      if (result.priorityAllocation) {
        label.priorityColor = result.priorityAllocation.color;
        label.priorityOrderId = result.priorityAllocation.orderId;
        label.priorityNumber = result.priorityAllocation.priority;
      }
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
    } catch (error) {
      toast({
        title: t("factory-stock.reprintPreparationFailed"),
        description: getErrorDetails(error).message,
        variant: "destructive",
      });
      return;
    }

    if (isZebraMode() && !requiresColorLabelPrinting([label])) {
      try {
        const zpl = buildZplBatch([label], true);
        await printRawZpl(zpl);
        toast({ title: t("factory-stock.labelSentToZebra") });
      } catch (err) {
        toast({
          title: t("factory-stock.zebraPrintFailedFalling"),
          description: getErrorDetails(err).message,
          variant: "destructive",
        });
        openBrowserReprint([label]);
      }
    } else {
      if (isZebraMode())
        toast({
          title: t("factory-stock.colorLabelsUseBrowser"),
          description: t("factory-stock.zebraRawIsMonochrome"),
        });
      openBrowserReprint([label]);
    }
  };

  const companyName = useOptionalCompany()?.selectedCompany?.name;
  const openBrowserReprint = (entries: LabelData[], designColor?: A4DesignColor) => {
    const labels = withGermanGoodsBaleBrand(entries, companyName);
    prefetchBannersForPrint();
    const fmt = getPaperFormat();
    if (needsFactoryBaleBannerPicker(fmt, designColor, labels)) {
      setPendingReprintLabels(labels);
      setDesignPickerOpen(true);
      return;
    }
    printLabelSheets(labels, designColor, { toast });
  };
  return {
    bulkUpdateNamesMutation,
    handleReprint,
    openBrowserReprint,
    reimportMutation,
    removeMutation,
    repackBale,
    returnToStockMutation,
    saveEditName,
    startEditName,
    toggleSelect,
    toggleSelectAll,
  };
}

function createResolveLabel({ baleRow }: { baleRow: BaleRow }) {
  return () => ({
    referenceNumber: baleRow.bale.referenceNumber || baleRow.bale.baleCode,
    articleCode: baleRow.product?.articleCode || baleRow.bale.articleCode || baleRow.bale.category || "",
    pieces: baleRow.bale.quantity || 1,
    approxWeightKg: baleRow.bale.weightKg || "0",
    productName: baleRow.bale.productName || baleRow.product?.name || baleRow.bale.category || "",
    designColor: baleRow.product?.labelDesignColor || undefined,
  });
}
