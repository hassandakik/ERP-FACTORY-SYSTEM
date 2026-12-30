// Extracted from ./FactoryPriceList.tsx to keep that module under the source-size cap.
import { XL } from "@shared/reportColors";
import { styleFactoryOperationalWorkbook } from "@shared/universal-excel/factoryOperationalStyle";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import { getErrorDetails } from "@shared/errorUtils";
import { queryClient } from "@/lib/queryClient";
import { productMatchesSearch } from "@shared/factoryProductSearch";
import { useFactoryPriceListData } from "./useFactoryPriceListData";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";

export function useFactoryPriceListState() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const {
    mhd,
    toast,
    modeApiRequest,
    recordChanges,
    search,
    setSearch,
    categoryFilter,
    setCategoryFilter,
    showZeroOnly,
    setShowZeroOnly,
    editingCell,
    setEditingCell,
    setIsUploading,
    isUploading,
    inputRef,
    fileInputRef,
    products,
    refetchProducts,
    productsError,
    isLoading,
    categories,
    updatePriceMutation,
    handleStartEdit,
  } = useFactoryPriceListData();

  const handleSave = (advance = false) => {
    if (!editingCell || updatePriceMutation.isPending) return;
    const val = Number(editingCell.value.trim());
    if (!Number.isFinite(val) || val < 0) {
      toast({
        title: t("factory-sales.updateFailed"),
        description: t("factory-sales.pleaseEnterAValid2"),
        variant: "destructive",
      });
      return;
    }

    // Enter advances to the next product selling price.
    let nextCell: { productId: number; field: "sellingPrice"; value: string } | undefined;
    if (advance) {
      const index = filteredProducts.findIndex((product) => product.id === editingCell.productId);
      if (index >= 0 && index + 1 < filteredProducts.length) {
        const nextProduct = filteredProducts[index + 1];
        nextCell = { productId: nextProduct.id, field: "sellingPrice", value: nextProduct.sellingPrice || "0" };
      }
    }

    updatePriceMutation.mutate({
      id: editingCell.productId,
      field: editingCell.field,
      value: val.toFixed(2),
      nextCell,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSave(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setEditingCell(null);
    }
  };

  const downloadTemplate = createDownloadTemplate({ t, products });

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const { readFile } = await import("@/lib/excelHelper");
    const file = e.target.files?.[0];
    if (!file || !recordChanges.allowed) return;
    e.target.value = "";

    setIsUploading(true);
    try {
      const wb = await readFile(file);
      const ws = wb.worksheets[0];
      if (!ws) throw new Error(t("factory-sales.noWorksheetFoundIn"));

      const prices: { id: number; sellingPrice?: string }[] = [];

      ws.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return; // skip header
        const rawId = row.getCell(1).value;
        const id = parseInt(String(rawId ?? ""));
        if (isNaN(id) || id <= 0) return;

        const rawSell = row.getCell(4).value;

        prices.push({
          id,
          sellingPrice: rawSell !== null && rawSell !== undefined ? String(rawSell) : undefined,
        });
      });

      if (prices.length === 0) throw new Error(t("factory-sales.noValidRowsFound2"));

      const res = await modeApiRequest("POST", "/api/factory/bale-products/bulk-update-prices", { prices });
      const result = await res.json();
      void queryClient.invalidateQueries({ queryKey: [API.factory.baleProducts.path] });
      toast({
        title: t("factory-sales.pricesUpdated2"),
        description: t("factory-sales.productSUpdated", {
          updated: String(result.updated),
          value: String(result.skipped > 0 ? t("factory-sales.skipped", { skipped: String(result.skipped) }) : ""),
        }),
      });
    } catch (err) {
      toast({
        title: t("factory-sales.uploadFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
    }
  };

  const filteredProducts = mhd
    .sortRows(products, (p) => p.articleCode)
    .filter((p) => {
      if (!p.active) return false;
      const matchSearch =
        productMatchesSearch(p, search) ||
        (Boolean(search.trim()) &&
          mhd.nameFor(p.articleCode, p.name).toLowerCase().includes(search.trim().toLowerCase()));
      const matchCategory = categoryFilter === "all" || String(p.categoryId) === categoryFilter;
      // Keep the active editing row visible during a price refresh.
      const matchZeroOnly = !showZeroOnly || parseFloat(p.sellingPrice || "0") === 0 || editingCell?.productId === p.id;
      return matchSearch && matchCategory && matchZeroOnly;
    });

  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  const updatedCount = products.filter((p) => p.active && parseFloat(p.sellingPrice || "0") > 0).length;
  const totalActive = products.filter((p) => p.active).length;
  return {
    refetchProducts,
    productsError,
    categories,
    categoryFilter,
    categoryMap,
    downloadTemplate,
    editingCell,
    fileInputRef,
    filteredProducts,
    handleKeyDown,
    handleSave,
    handleStartEdit,
    handleUpload,
    inputRef,
    isLoading,
    isUploading,
    mhd,
    products,
    recordChanges,
    search,
    setCategoryFilter,
    setEditingCell,
    setSearch,
    setShowZeroOnly,
    showZeroOnly,
    totalActive,
    updatePriceMutation,
    updatedCount,
  };
}

function createDownloadTemplate({
  t,
  products,
}: {
  t: typeof factorySalesText;
  products: ReturnType<typeof useFactoryPriceListData>["products"];
}) {
  return async () => {
    const { ExcelJS } = await import("@/lib/excelHelper");
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Price List");

    ws.columns = [
      { header: t("factory-sales.idDoNotEdit"), key: "id", width: 18 },
      { header: t("factory-sales.articleCode"), key: "articleCode", width: 18 },
      { header: t("factory-sales.baleName"), key: "name", width: 36 },
      { header: t("factory-sales.sellingPriceBale"), key: "sellingPrice", width: 24 },
    ];

    const headerRow = ws.getRow(1);
    headerRow.font = { bold: true, color: { argb: XL.brand } };
    headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.brandTint } };
    headerRow.alignment = { vertical: "middle" };
    headerRow.height = 18;

    const activeProducts = products.filter((p) => p.active);
    for (const p of activeProducts) {
      const sp = parseFloat(p.sellingPrice || "0");
      const row = ws.addRow({
        id: p.id,
        articleCode: p.articleCode || p.code || "",
        name: p.name,
        sellingPrice: sp > 0 ? sp : "",
      });
      // Gray out read-only columns (ID, Article Code, Bale Name)
      for (let c = 1; c <= 3; c++) {
        row.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.panel } };
        row.getCell(c).font = { color: { argb: XL.muted } };
      }
      // Highlight editable price columns
      for (let c = 4; c <= 4; c++) {
        row.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: XL.warningSoft } };
      }
    }

    ws.views = [{ state: "frozen", ySplit: 1 }];
    // Import contract stays unchanged: headers remain at row 1 and editable
    // price cells retain their visual cues.
    styleFactoryOperationalWorkbook(wb, [{ name: "Price List", headerRow: 1 }], undefined);
    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer as ArrayBuffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    downloadBlob(blob, exportFileName("factory price list", "xlsx"));
  };
}
