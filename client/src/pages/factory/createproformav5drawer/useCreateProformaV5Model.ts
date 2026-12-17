import { useMemo } from "react";
import type { ArticleRow, Props } from "./types";
import { useCreateProformaV5Handlers } from "./useCreateProformaV5Handlers";

export function useCreateProformaV5Model({ open, onClose, articleRows: allArticleRows, onSuccess }: Props) {
  const articleRows = useArticleRows(allArticleRows);
  const createProformaV5Handlers = useCreateProformaV5Handlers(open, onClose, articleRows, onSuccess);
  const {
    hs,
    handleQtyChange,
    handleQtyKeyDown,
    applyCatalogSellingPrice,
    applyCatalogProductionPrice,
    updateContainerName,
    addContainer,
    removeContainer,
    handleSubmit,
  } = createProformaV5Handlers;

  const map = hs.productMap();
  const n = hs.sendToLoading ? hs.containerNames.length : 0;

  // Zero-stock rows are opt-in for every balance/search/catalog filter.
  const zeroItemCount = articleRows.filter((row) => row.currentStock === 0).length;
  const stockRows = hs.showZeroItems ? articleRows : articleRows.filter((row) => (row.currentStock ?? 0) > 0);
  const garbageWipersCount = stockRows.filter(isGarbageOrWipers).length;

  const totalQty = articleRows.reduce((s, r) => {
    const v = parseInt(hs.quantities[r.articleCode] || "0");
    return s + (isNaN(v) || v < 0 ? 0 : v);
  }, 0);
  const totalExpected = hs.sendToLoading && n > 0 ? totalQty * n : totalQty;
  const totalKg = articleRows.reduce((s, r) => {
    const qty = parseInt(hs.quantities[r.articleCode] || "0");
    if (isNaN(qty) || qty <= 0) return s;
    const p = map.get(r.articleCode);
    const w = parseFloat(p?.weightPerBaleKg || "0");
    return s + qty * w;
  }, 0);

  const filledLines = articleRows.filter((r) => {
    const v = hs.quantities[r.articleCode];
    return v && parseInt(v) > 0;
  }).length;

  const warningCount = articleRows.filter((r) => {
    const qty = parseInt(hs.quantities[r.articleCode] || "0");
    if (isNaN(qty) || qty <= 0) return false;
    const request = hs.sendToLoading && n > 0 ? qty * n : qty;
    return (r.currentStock ?? 0) - request < 0;
  }).length;

  const nonPositiveCount = stockRows.filter((r) => r.freeToPromise <= 0).length;

  const totalValue = articleRows.reduce((s, r) => {
    const qty = parseInt(hs.quantities[r.articleCode] || "0");
    if (isNaN(qty) || qty <= 0) return s;
    const mode = hs.pricingModes[r.articleCode] ?? "per_bale";
    if (mode === "per_kg") {
      const pkgRate = parseFloat(hs.kgPrices[r.articleCode] || "0");
      const p = map.get(r.articleCode);
      const avgWt = parseFloat(p?.weightPerBaleKg || "0");
      return s + qty * avgWt * pkgRate;
    }
    const price = parseFloat(hs.sellingPrices[r.articleCode] || "0");
    return s + qty * price;
  }, 0);

  const negativeCount = stockRows.filter((r) => r.freeToPromise < 0).length;

  const visibleRows = (() => {
    if (hs.showNegativeOnly) {
      let base = stockRows.filter((r) => r.freeToPromise < 0);
      if (hs.articleSearch.trim()) {
        const q = hs.articleSearch.toLowerCase();
        base = base.filter((r) => r.productName.toLowerCase().includes(q) || r.articleCode.toLowerCase().includes(q));
      }
      if (hs.catalogFilter !== "__all__")
        base = base.filter((r) => (r.categoryName?.trim() || "__uncategorized__") === hs.catalogFilter);
      return base;
    }
    let base = stockRows;
    if (hs.hideNonPositive) base = base.filter((r) => r.freeToPromise > 0);
    if (!hs.showGarbageWipers)
      base = base.filter(
        (r) => !isGarbageOrWipers(r) || (hs.quantities[r.articleCode] && parseInt(hs.quantities[r.articleCode]) > 0)
      );
    if (hs.articleSearch.trim()) {
      const q = hs.articleSearch.toLowerCase();
      base = base.filter((r) => r.productName.toLowerCase().includes(q) || r.articleCode.toLowerCase().includes(q));
    }
    if (hs.catalogFilter !== "__all__")
      base = base.filter((r) => (r.categoryName?.trim() || "__uncategorized__") === hs.catalogFilter);
    return base;
  })();

  const visibleTotalBalance = visibleRows.reduce((s, r) => s + r.freeToPromise, 0);

  const proformaDetails = buildProformaDetails(hs);
  return {
    articleRows,
    ...proformaDetails,
    isActive: hs.isActive,
    setIsActive: hs.setIsActive,
    quantities: hs.quantities,
    setQuantities: hs.setQuantities,
    sellingPrices: hs.sellingPrices,
    setSellingPrices: hs.setSellingPrices,
    sendToLoading: hs.sendToLoading,
    setSendToLoading: hs.setSendToLoading,
    containerCount: hs.containerCount,
    setContainerCount: hs.setContainerCount,
    containerNames: hs.containerNames,
    pricingModes: hs.pricingModes,
    setPricingModes: hs.setPricingModes,
    kgPrices: hs.kgPrices,
    setKgPrices: hs.setKgPrices,
    draftStatus: hs.draftStatus,
    appliedPrice: hs.appliedPrice,
    setAppliedPrice: hs.setAppliedPrice,
    errors: hs.errors,
    setErrors: hs.setErrors,
    hideNonPositive: hs.hideNonPositive,
    setHideNonPositive: hs.setHideNonPositive,
    showZeroItems: hs.showZeroItems,
    setShowZeroItems: hs.setShowZeroItems,
    zeroItemCount,
    showNegativeOnly: hs.showNegativeOnly,
    setShowNegativeOnly: hs.setShowNegativeOnly,
    showGarbageWipers: hs.showGarbageWipers,
    setShowGarbageWipers: hs.setShowGarbageWipers,
    articleSearch: hs.articleSearch,
    setArticleSearch: hs.setArticleSearch,
    catalogFilter: hs.catalogFilter,
    setCatalogFilter: hs.setCatalogFilter,
    catalogCategories: hs.catalogCategories,
    qtyRefs: hs.qtyRefs,
    customersQuery: hs.customersQuery,
    productsQuery: hs.productsQuery,
    customerPriceListQuery: hs.customerPriceListQuery,
    createMutation: hs.createMutation,
    handleQtyChange,
    handleQtyKeyDown,
    applyCatalogSellingPrice,
    applyCatalogProductionPrice,
    updateContainerName,
    addContainer,
    removeContainer,
    handleSubmit,
    map,
    n,
    garbageWipersCount,
    totalQty,
    totalExpected,
    totalKg,
    filledLines,
    warningCount,
    nonPositiveCount,
    totalValue,
    negativeCount,
    visibleRows,
    visibleTotalBalance,
  };
}

function useArticleRows(allArticleRows: ArticleRow[]) {
  return useMemo(() => {
    // A stored IN_STOCK flag can include bales already scanned into orders.
    // Use the authoritative physical count and avoid duplicate article codes.
    const seen = new Set<string>();
    return allArticleRows.filter((row) => {
      const code = row.articleCode.trim().toLowerCase();
      if (
        typeof row.currentStock !== "number" ||
        !Number.isFinite(row.currentStock) ||
        row.currentStock < 0 ||
        seen.has(code)
      )
        return false;
      seen.add(code);
      return true;
    });
  }, [allArticleRows]);
}

function isGarbageOrWipers(row: ArticleRow) {
  const category = row.categoryName?.trim().toLowerCase();
  if (category) return category === "wipers" || category === "garbage";
  const name = row.productName.toLowerCase();
  return name.includes("wiper") || name.includes("garbage");
}
function buildProformaDetails(hs: ReturnType<typeof useCreateProformaV5Handlers>["hs"]) {
  return {
    customerId: hs.customerId,
    setCustomerId: hs.setCustomerId,
    proformaName: hs.proformaName,
    setProformaName: hs.setProformaName,
    destination: hs.destination,
    setDestination: hs.setDestination,
  };
}
