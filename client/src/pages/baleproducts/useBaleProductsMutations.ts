import { useSaveAction } from "@/hooks/use-save-action";
import { productImportNotice, sourceImportNotice, detectedColumnLabels } from "./baleImportNotices";

// Extracted from ./useBaleProductsModel.tsx to keep that module under the source-size cap.
import { queryClient } from "@/lib/queryClient";
import type { FactoryBaleProduct } from "@shared/schema";
import { downloadNoPriceBaleOrderSheet, downloadPricedBaleOrderSheet } from "./baleOrderSheetExport";
import { useBaleProductsState } from "./useBaleProductsState";
import { API } from "@/lib/api/endpoints";
import { clientLog } from "@/lib/clientLog";
import { baleproductsText } from "@/i18n/catalog/baleproducts";
import { type ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { type RequestDelegate } from "@/lib/factoryApiHelpers";
import { type Dispatch, type SetStateAction } from "react";

export function useBaleProductsMutations({
  activeProducts,
  categoryMap,
  editingProduct,
  hideAvgRate,
  hideSellingPriceBP,
  modeApiRequest,
  recordChanges,
  setEditingProduct,
  setImportDialogOpen,
  setImportFile,
  setImportPreview,
  setSelectedIds,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useBaleProductsState>>,
  | "activeProducts"
  | "categoryMap"
  | "editingProduct"
  | "hideAvgRate"
  | "hideSellingPriceBP"
  | "modeApiRequest"
  | "recordChanges"
  | "setEditingProduct"
  | "setImportDialogOpen"
  | "setImportFile"
  | "setImportPreview"
  | "setSelectedIds"
  | "toast"
>) {
  const importMutation = useSaveAction({
    mutationFn: async (file: File) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/factory/bale-products/import-excel", {
        method: "POST",
        body: formData,
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || baleproductsText("baleproducts.importFailed"));
      }
      return response.json();
    },
    onSaved: (result) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.baleProducts.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.categories.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/location-inventory"], exact: false });

      const cols = result.detectedColumns || {};
      const detectedInfo = detectedColumnLabels(cols);

      const noPriceColsFound = !cols.sellingPrice;
      const allSkipped = result.skippedNoArticleCode > 0 && result.created + result.updated === 0;

      if (allSkipped || !cols.articleCode) {
        toast({
          title: baleproductsText("baleproducts.importWarning"),
          description: baleproductsText("baleproducts.articleCodeColumnMissing", {
            columns:
              Object.keys(result.detectedColumns || {})
                .filter((k) => result.detectedColumns[k])
                .map((k: string) => `"${result.detectedColumns[k]}"`)
                .join(", ") || baleproductsText("baleproducts.noColumnsDetected"),
          }),
          variant: "destructive",
        });
      } else if (cols.source) {
        toast(sourceImportNotice(result));
      } else if (noPriceColsFound) {
        toast({
          title: baleproductsText("baleproducts.importCompleteNoPrices"),
          description: baleproductsText("baleproducts.updatedCreatedColumnDetected", {
            updated: result.updated || 0,
            created: result.created || 0,
            detectedInfo,
          }),
          variant: "destructive",
        });
      } else {
        toast(productImportNotice(result, detectedInfo));
      }

      setImportDialogOpen(false);
      setImportPreview([]);
      setImportFile(null);
    },
    errorTitle: baleproductsText("baleproducts.importError"),
  });

  const editProductMutation = useSaveAction({
    mutationFn: async (
      data: Partial<{
        name: string;
        weightPerBaleKg: number | null;
        articleCode: string;
        description: string;
        categoryId: number | null;
        source: string | null;
        labelDesignColor: string | null;
        productionPrice: string;
        sellingPrice: string;
        grade: string;
      }>
    ) => saveProductDetails(recordChanges, editingProduct, modeApiRequest, data),
    invalidate: [[API.factory.baleProducts.path], { queryKey: ["/api/factory/location-inventory"], exact: false }],
    success: (result: { product: FactoryBaleProduct; balesUpdated: number }) => ({
      title: baleproductsText("baleproducts.productUpdated"),
      description: baleproductsText("baleproducts.baleSAlsoUpdated", { balesUpdated: result.balesUpdated }),
    }),
    onSaved: (result: { product: FactoryBaleProduct; balesUpdated: number }) => {
      finishProductEdit(editingProduct, result, setEditingProduct);
    },
    errorTitle: baleproductsText("baleproducts.updateFailed"),
  });

  const colorUpdateMutation = useSaveAction({
    mutationFn: async ({ id, labelDesignColor }: { id: number; labelDesignColor: string | null }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await modeApiRequest("POST", `/api/factory/bale-products/${id}/cascade-update`, {
        labelDesignColor,
      });
      if (!response.ok) {
        const details = await response.json().catch(() => ({}));
        throw new Error(details.message || baleproductsText("baleproducts.failedToUpdateLabel"));
      }
      return response.json();
    },
    invalidate: [[API.factory.baleProducts.path]],
    success: baleproductsText("baleproducts.labelColorUpdated"),
    errorTitle: baleproductsText("baleproducts.updateFailed"),
  });

  const deleteProductMutation = useSaveAction({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await modeApiRequest("DELETE", `/api/factory/bale-products/${id}`);
      if (!response.ok) throw new Error(baleproductsText("baleproducts.failedToDeleteProduct"));
      return response.json();
    },
    invalidate: [[API.factory.baleProducts.path]],
    success: {
      title: baleproductsText("baleproducts.productDeleted"),
      description: baleproductsText("baleproducts.theProductHasBeen"),
    },
    onSaved: () => {
      setEditingProduct(null);
    },
    errorTitle: baleproductsText("baleproducts.deleteFailed"),
  });

  const bulkToggleActiveMutation = useSaveAction({
    mutationFn: async ({ ids, active }: { ids: number[]; active: boolean }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await modeApiRequest("POST", "/api/factory/bale-products/bulk-toggle-active", { ids, active });
      if (!response.ok) throw new Error(baleproductsText("baleproducts.failedToUpdateProducts"));
      return response.json();
    },
    invalidate: [[API.factory.baleProducts.path]],
    success: (_data, variables) => ({
      title: variables.active
        ? baleproductsText("baleproducts.productsUnhidden")
        : baleproductsText("baleproducts.productsHidden"),
      description: baleproductsText("baleproducts.productSUpdated", { count: String(variables.ids.length) }),
    }),
    onSaved: () => {
      setSelectedIds(new Set());
    },
    errorTitle: baleproductsText("baleproducts.updateFailed"),
  });

  const handleExportExcel = async (priceType: "selling" | "production") => {
    if (priceType === "selling" && hideSellingPriceBP) {
      toast({ title: baleproductsText("baleproducts.sellingPriceIsHidden"), variant: "destructive" });
      return;
    }
    if (priceType === "production" && hideAvgRate) {
      toast({ title: baleproductsText("baleproducts.productionPriceIsHidden"), variant: "destructive" });
      return;
    }
    if (!activeProducts || activeProducts.length === 0) {
      toast({ title: baleproductsText("baleproducts.noProductsToExport"), variant: "destructive" });
      return;
    }
    try {
      const { priceHeader } = await downloadPricedBaleOrderSheet({
        priceType,
        products: activeProducts,
        categoryMap,
      });
      toast({ title: baleproductsText("baleproducts.orderSheetDownloaded", { priceHeader }) });
    } catch (err) {
      clientLog.error("Export failed", err);
      toast({ title: baleproductsText("baleproducts.exportFailed"), variant: "destructive" });
    }
  };

  const handleExportNoPrices = async () => {
    if (!activeProducts || activeProducts.length === 0) {
      toast({ title: baleproductsText("baleproducts.noProductsToExport"), variant: "destructive" });
      return;
    }
    try {
      await downloadNoPriceBaleOrderSheet({ products: activeProducts, categoryMap });
      toast({ title: baleproductsText("baleproducts.orderSheetNoPrices") });
    } catch (err) {
      clientLog.error("Export failed", err);
      toast({ title: baleproductsText("baleproducts.exportFailed"), variant: "destructive" });
    }
  };
  return {
    bulkToggleActiveMutation,
    colorUpdateMutation,
    deleteProductMutation,
    editProductMutation,
    handleExportExcel,
    handleExportNoPrices,
    importMutation,
  };
}

function finishProductEdit(
  editingProduct: FactoryBaleProduct | null,
  result: { product: FactoryBaleProduct; balesUpdated: number },
  setEditingProduct: Dispatch<SetStateAction<FactoryBaleProduct | null>>
) {
  if (editingProduct && result.product.name !== editingProduct.name) {
    // Factory query keys include URL suffixes and company scopes.
    void queryClient.invalidateQueries({
      predicate: ({ queryKey }) => queryKey.some((key) => typeof key === "string" && key.startsWith("/api/factory/")),
      refetchType: "active",
    });
  }
  setEditingProduct(null);
}

async function saveProductDetails(
  recordChanges: ExistingRecordChangeAccess,
  editingProduct: FactoryBaleProduct | null,
  modeApiRequest: RequestDelegate,
  data: Partial<{
    name: string;
    weightPerBaleKg: number | null;
    articleCode: string;
    description: string;
    categoryId: number | null;
    source: string | null;
    labelDesignColor: string | null;
    productionPrice: string;
    sellingPrice: string;
    grade: string;
  }>
) {
  if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
  if (!editingProduct) throw new Error(baleproductsText("baleproducts.selectAProductBefore"));
  const response = await modeApiRequest("POST", `/api/factory/bale-products/${editingProduct.id}/cascade-update`, data);
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.message || baleproductsText("baleproducts.failedToUpdateBale"));
  if (!result?.product) throw new Error(baleproductsText("baleproducts.theProductUpdateReturned"));
  return result;
}
