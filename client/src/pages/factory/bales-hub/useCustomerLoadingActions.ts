// Extracted from ./useCustomerLoadingState.ts
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { apiRequest } from "@/lib/queryClient";
import type { ColumnKey, CustomerLoadingProduct } from "./customerLoadingTypes";
import { useCustomerLoadingData } from "./useCustomerLoadingData";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useCustomerLoadingActions({
  customerId,
  draftQuantities,
  hasInvalidSelectedLine,
  loadingQuery,
  proformaDestination,
  proformaName,
  queryClient,
  selectedProductIds,
  setAvailableNegativeFilter,
  setAvailableZeroFilter,
  setCategoryFilter,
  setDraftPrices,
  setDraftQuantities,
  setLoadingFilter,
  setPage,
  setPreviewOpen,
  setProformaDestination,
  setProformaName,
  setSearch,
  setSelectedProductIds,
  setVisibleColumns,
  setWeightFilter,
  toast,
  validSelectedLines,
  visibleColumns,
  visibleProducts,
}: Pick<
  Awaited<ReturnType<typeof useCustomerLoadingData>>,
  | "customerId"
  | "draftQuantities"
  | "hasInvalidSelectedLine"
  | "loadingQuery"
  | "proformaDestination"
  | "proformaName"
  | "queryClient"
  | "selectedProductIds"
  | "setAvailableNegativeFilter"
  | "setAvailableZeroFilter"
  | "setCategoryFilter"
  | "setDraftPrices"
  | "setDraftQuantities"
  | "setLoadingFilter"
  | "setPage"
  | "setPreviewOpen"
  | "setProformaDestination"
  | "setProformaName"
  | "setSearch"
  | "setSelectedProductIds"
  | "setVisibleColumns"
  | "setWeightFilter"
  | "toast"
  | "validSelectedLines"
  | "visibleColumns"
  | "visibleProducts"
>) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const createProformaMutation = useRecordChangeMutation({
    mutationFn: createProformaRequest({
      customerId,
      validSelectedLines,
      hasInvalidSelectedLine,
      t,
      proformaName,
      proformaDestination,
    }),
    onSuccess: (created) => {
      setPreviewOpen(false);
      resetSelection();
      setProformaName("");
      setProformaDestination("");
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/customer-proformas"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/v5/stock-allocation"] });
      toast({
        title: t("factory-stock.proformaCreated"),
        description: created?.name
          ? t("factory-stock.wasCreatedSuccessfully", { name: String(created.name) })
          : t("factory-stock.theProformaWasCreated"),
      });
    },
    onError: saveErrorToast(toast, { title: t("factory-stock.failedToCreateProforma") }),
  });

  const summary = loadingQuery.data?.summary;
  const allVisibleSelected = visibleProducts.length > 0 && visibleProducts.every((p) => selectedProductIds.has(p.id));
  const isColumnVisible = (key: ColumnKey) => visibleColumns.has(key);

  function resetSelection() {
    setSelectedProductIds(new Set());
    setDraftQuantities({});
    setDraftPrices({});
  }
  function resetFilters() {
    setSearch("");
    setLoadingFilter("ALL");
    setCategoryFilter("ALL");
    setWeightFilter("ALL");
    setAvailableZeroFilter("SHOW_ZERO");
    setAvailableNegativeFilter("SHOW_NEGATIVE");
    setPage(1);
  }
  function toggleProduct(product: CustomerLoadingProduct, checked: boolean) {
    setSelectedProductIds((current) => {
      const next = new Set(current);
      checked ? next.add(product.id) : next.delete(product.id);
      return next;
    });
    if (checked && !draftQuantities[product.id]) setDraftQuantities((current) => ({ ...current, [product.id]: "1" }));
  }
  function selectProductFromQuantity(productId: number) {
    setSelectedProductIds((current) => {
      if (current.has(productId)) return current;
      const next = new Set(current);
      next.add(productId);
      return next;
    });
  }
  function toggleColumn(key: ColumnKey, checked: boolean) {
    setVisibleColumns((current) => {
      const next = new Set(current);
      checked ? next.add(key) : next.delete(key);
      return next;
    });
  }
  return {
    allVisibleSelected,
    createProformaMutation,
    isColumnVisible,
    resetFilters,
    resetSelection,
    selectProductFromQuantity,
    summary,
    toggleColumn,
    toggleProduct,
  };
}

function createProformaRequest({
  customerId,
  validSelectedLines,
  hasInvalidSelectedLine,
  t,
  proformaName,
  proformaDestination,
}: {
  customerId: string;
  validSelectedLines: {
    product: CustomerLoadingProduct;
    quantity: number;
    rawPrice: string;
    pricePerBale: number;
    priceValid: boolean;
    totalKg: number;
    lineTotal: number;
  }[];
  hasInvalidSelectedLine: boolean;
  t: typeof factoryStockText;
  proformaName: string;
  proformaDestination: string;
}) {
  return async () => {
    if (!customerId || validSelectedLines.length === 0 || hasInvalidSelectedLine)
      throw new Error(t("factory-stock.everySelectedProductNeeds"));
    const name = proformaName.trim();
    if (!name) throw new Error(t("factory-stock.proformaNameIsRequired"));
    if (!proformaDestination.trim()) throw new Error(t("factory-stock.proformaDestinationIsRequired"));
    const response = await apiRequest("POST", "/api/factory/customer-proformas/bulk", {
      customerId: Number(customerId),
      name,
      destination: proformaDestination.trim(),
      isActive: true,
      lines: validSelectedLines.map(({ product, quantity, pricePerBale }) => ({
        articleCode: product.articleCode || product.code,
        productName: product.name,
        quantity,
        pricePerBale: String(pricePerBale),
        productionPricePerBale: String(product.productionPrice ?? "0"),
        pricingMode: "per_bale",
      })),
    });
    return response.json();
  };
}
