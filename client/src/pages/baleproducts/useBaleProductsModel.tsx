import type { FactoryBaleProduct } from "@shared/schema";
import { errorToast } from "@/lib/errorToast";
import { readBaleWeight, readProductName, readItemIdentity } from "./baleProductImport";
import { getErrorDetails } from "@shared/errorUtils";

import type { ImportPreviewRow } from "./types";
import { useBaleProductsState } from "./useBaleProductsState";
import { useBaleProductsMutations } from "./useBaleProductsMutations";
import { downloadBaleProductTemplate } from "./downloadBaleProductTemplate";
import { baleproductsText, baleproductsText as t } from "@/i18n/catalog/baleproducts";

/** The products a sources sheet can name: the import finds them by article code. */
const sourceRows = (products: FactoryBaleProduct[] | undefined) =>
  (products ?? [])
    .filter((product) => product.articleCode)
    .map((product) => ({
      "Article Code": product.articleCode ?? "",
      Source: product.source ?? "",
    }));

export function useBaleProductsModel(catalogView?: Parameters<typeof useBaleProductsState>[0]) {
  const {
    activeProducts,
    adminAuthOpen,
    categories,
    categoryMap,
    createCategoryMutation,
    createDialogOpen,
    deleteCategoryMutation,
    designColors,
    distinctWeights,
    productForm,
    editForm,
    editingCategory,
    editingProduct,
    expandedCategories,
    fileInputRef,
    filterCategoryId,
    filterSource,
    sources,
    filterWeight,
    hiddenProducts,
    hideAvgRate,
    hideSellingPriceBP,
    importDialogOpen,
    importError,
    importFile,
    importPreview,
    isAdmin,
    isLoading,
    modeApiRequest,
    newCategoryName,
    noColorCount,
    pendingAdminAuth,
    pendingDelete,
    products,
    recordChanges,
    searchQuery,
    selectedActiveIds,
    selectedHiddenIds,
    selectedIds,
    setAdminAuthOpen,
    setCreateDialogOpen,
    setEditForm,
    setEditingCategory,
    setEditingProduct,
    setExpandedCategories,
    setFilterCategoryId,
    setFilterSource,
    setFilterWeight,
    setImportDialogOpen,
    setImportError,
    setImportFile,
    setImportPreview,
    setNewCategoryName,
    setPendingAdminAuth,
    setPendingDelete,
    setSearchQuery,
    setSelectedIds,
    setShowCategories,
    setShowHidden,
    setShowNoColor,
    setShowZeroPrice,
    showCategories,
    showHidden,
    showNoColor,
    showZeroPrice,
    toast,
    toggleSelectAll,
    toggleSelectId,
    updateCategoryMutation,
  } = useBaleProductsState(catalogView);
  const {
    bulkToggleActiveMutation,
    colorUpdateMutation,
    deleteProductMutation,
    editProductMutation,
    handleExportExcel,
    handleExportNoPrices,
    importMutation,
  } = useBaleProductsMutations({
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
  });
  const { handleConfirmImport, handleDownloadTemplate, handleFileSelect } = useBaleProductsModelPart3({
    fileInputRef,
    importFile,
    importMutation,
    setImportDialogOpen,
    setImportError,
    setImportFile,
    setImportPreview,
    toast,
  });

  const handleExportSources = async () => {
    try {
      const XLSX = await import("@/lib/excelHelper");
      const rows = sourceRows(products);
      if (!rows.length) {
        toast(errorToast(t("baleproducts.noProductsExport")));
        return;
      }
      const ws = XLSX.utils.json_to_sheet(rows);
      ws["!cols"] = [{ wch: 20 }, { wch: 28 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Product Sources");
      await XLSX.writeFile(wb, "bale_product_sources.xlsx");
      toast({ title: t("baleproducts.productSources") });
    } catch {
      toast(errorToast(t("baleproducts.sourceExportFailed")));
    }
  };
  // prettier-ignore
  return { designColors, createDialogOpen, setCreateDialogOpen, adminAuthOpen, setAdminAuthOpen, pendingAdminAuth, setPendingAdminAuth, importDialogOpen, setImportDialogOpen, importPreview, setImportPreview, importError, setImportFile, showCategories, setShowCategories, expandedCategories, setExpandedCategories, newCategoryName, setNewCategoryName, editingCategory, setEditingCategory, editingProduct, setEditingProduct, productForm, editForm, setEditForm, pendingDelete, setPendingDelete, selectedIds, setSelectedIds, showHidden, setShowHidden, showZeroPrice, setShowZeroPrice, showNoColor, setShowNoColor, filterCategoryId, setFilterCategoryId, filterSource, setFilterSource, sources, filterWeight, setFilterWeight, searchQuery, setSearchQuery, fileInputRef, isAdmin, hideAvgRate, hideSellingPriceBP, products, isLoading, categories, categoryMap, noColorCount, distinctWeights, activeProducts, hiddenProducts, toggleSelectId, toggleSelectAll, selectedActiveIds, selectedHiddenIds, createCategoryMutation, updateCategoryMutation, deleteCategoryMutation, importMutation, editProductMutation, colorUpdateMutation, deleteProductMutation, bulkToggleActiveMutation, handleExportExcel, handleExportNoPrices, handleExportSources, handleDownloadTemplate, handleFileSelect, handleConfirmImport, canChangeExistingRecords: recordChanges.allowed, canCreate: recordChanges.canCreate } as const;
}

function useBaleProductsModelPart3({
  fileInputRef,
  importFile,
  importMutation,
  setImportDialogOpen,
  setImportError,
  setImportFile,
  setImportPreview,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useBaleProductsState>> & Awaited<ReturnType<typeof useBaleProductsMutations>>,
  | "fileInputRef"
  | "importFile"
  | "importMutation"
  | "setImportDialogOpen"
  | "setImportError"
  | "setImportFile"
  | "setImportPreview"
  | "toast"
>) {
  const handleDownloadTemplate = () => downloadBaleProductTemplate(toast);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError("");
    setImportPreview([]);
    setImportFile(file);

    try {
      const XLSX = await import("@/lib/excelHelper");
      const buffer = await file.arrayBuffer();
      const workbook = await XLSX.read(buffer, { type: "array" });
      const sheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(worksheet);
      // Reject legacy cost columns to ensure an import cannot silently alter stored costs.
      const costHeaders = new Set(["productionprice", "costprice"]);
      const importedHeaders = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1 })[0] ?? [];
      if (importedHeaders.some((header) => costHeaders.has(String(header).toLowerCase().replace(/[ _]/g, "")))) {
        throw new Error(baleproductsText("baleproducts.removeTheProductionPrice"));
      }
      const headers = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1 })[0] ?? [];
      const hasSourceColumn = headers.some((header) => String(header).trim().toLowerCase() === "source");

      if (rows.length === 0) throw new Error(baleproductsText("baleproducts.excelFileIsEmpty"));

      const preview: ImportPreviewRow[] = rows.map((row) => {
        const { source, sourceOnly, articleCode } = readItemIdentity(row, hasSourceColumn);
        const rawSellPrice =
          row["Selling Price"] ?? row["selling price"] ?? row.sellingPrice ?? row.selling_price ?? null;
        return {
          articleCode: articleCode || "",
          name: readProductName(row),
          category: (row.category || row.Category || row.category_name || "").toString().trim(),
          source,
          sourceOnly,
          description: (row.description || row.Description || "").toString().trim(),
          weightPerBaleKg: readBaleWeight(row),
          sellingPrice:
            rawSellPrice !== null && rawSellPrice !== "" ? parseFloat(String(rawSellPrice)) || undefined : undefined,
          active: row.active === undefined ? true : Boolean(row.active),
        };
      });

      const missing = preview.filter((r) => !r.articleCode || (!r.name && !r.sourceOnly));
      if (missing.length > 0) {
        setImportError(baleproductsText("baleproducts.rowSMissingRequired", { count: String(missing.length) }));
      }

      setImportPreview(preview.filter((r) => r.articleCode && (r.name || (r.sourceOnly && r.source))));
      setImportDialogOpen(true);
    } catch (err) {
      setImportError(getErrorDetails(err).message || baleproductsText("baleproducts.failedToParseExcel"));
      setImportFile(null);
      toast(errorToast(baleproductsText("baleproducts.parseError"), getErrorDetails(err).message));
    }

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleConfirmImport = () => {
    if (!importFile) {
      toast(errorToast(baleproductsText("baleproducts.noFile"), baleproductsText("baleproducts.pleaseSelectFile")));
      return;
    }
    importMutation.mutate(importFile);
  };

  return { handleConfirmImport, handleDownloadTemplate, handleFileSelect };
}
