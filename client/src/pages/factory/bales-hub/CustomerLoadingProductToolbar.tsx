import type { CustomerLoadingProduct } from "@/pages/factory/bales-hub/customerLoadingTypes";
// Extracted from ./CustomerLoading.tsx to keep that module under the source-size cap.
import { Columns3, Package, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatNumber } from "../shared/customerLoadingFormat";
import type { AvailableNegativeFilter, AvailableZeroFilter, LoadingFilter } from "./customerLoadingTypes";
import { PAGE_SIZE } from "./customerLoadingHelpers";
import { useCustomerLoadingState } from "./useCustomerLoadingState";
import { SearchField } from "@/components/ui/search-field";
import { MobileFilters } from "@/components/ui/mobile-filters";
import { PaginationBar } from "@/components/PaginationBar";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";
export { CustomerLoadingSection } from "./CustomerLoadingSection";

const FILTER_TRIGGER_CLASS = "h-10 min-w-0 border-border bg-white shadow-sm dark:bg-slate-900/60";
const STATUS_TRIGGER = {
  className: FILTER_TRIGGER_CLASS,
  get "aria-label"() {
    return factoryStockText("factory-stock.status");
  },
  "data-testid": "customer-loading-status-filter",
} as const;
const CATEGORY_TRIGGER = {
  className: FILTER_TRIGGER_CLASS,
  get "aria-label"() {
    return factoryStockText("factory-stock.category");
  },
} as const;
const WEIGHT_TRIGGER = {
  className: FILTER_TRIGGER_CLASS,
  get "aria-label"() {
    return factoryStockText("factory-stock.weight");
  },
} as const;
const ZERO_STOCK_TRIGGER = {
  className: FILTER_TRIGGER_CLASS,
  get "aria-label"() {
    return factoryStockText("factory-stock.zeroStock");
  },
  "data-testid": "customer-loading-zero-stock-filter",
} as const;
const NEGATIVE_STOCK_TRIGGER = {
  className: FILTER_TRIGGER_CLASS,
  get "aria-label"() {
    return factoryStockText("factory-stock.negativeStock");
  },
  "data-testid": "customer-loading-negative-stock-filter",
} as const;

export function CustomerLoadingProductToolbar({
  availableNegativeFilter,
  availableZeroFilter,
  categories,
  categoryFilter,
  filteredProducts,
  loadingFilter,
  products,
  search,
  selectedProductIds,
  setAvailableNegativeFilter,
  setAvailableZeroFilter,
  setCategoryFilter,
  setColumnsOpen,
  setLoadingFilter,
  setPage,
  setSearch,
  setWeightFilter,
  weightFilter,
  weights,
}: Pick<
  ReturnType<typeof useCustomerLoadingState>,
  | "availableNegativeFilter"
  | "availableZeroFilter"
  | "categories"
  | "categoryFilter"
  | "filteredProducts"
  | "loadingFilter"
  | "products"
  | "search"
  | "selectedProductIds"
  | "setAvailableNegativeFilter"
  | "setAvailableZeroFilter"
  | "setCategoryFilter"
  | "setColumnsOpen"
  | "setLoadingFilter"
  | "setPage"
  | "setSearch"
  | "setWeightFilter"
  | "weightFilter"
  | "weights"
>) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const searchField = (
    <SearchField
      value={search}
      onValueChange={(v) => {
        setSearch(v);
        setPage(1);
      }}
      placeholder={t("factory-stock.searchNameArabicOr")}
      wrapperClassName="sm:col-span-2 lg:col-span-3 2xl:col-span-1"
      className="h-10 border-border bg-white shadow-sm dark:bg-slate-900/60"
      data-testid="customer-loading-search"
    />
  );
  return (
    <div className="border-b border-border bg-slate-50 p-4 dark:bg-[hsl(var(--factory-hue)_45%_17%)] sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-200">
            <Package className="h-5 w-5" />
          </div>
          <div>
            <ProductListSection filteredProducts={filteredProducts} />
            <div className="text-xs text-muted-foreground">
              {tNode("factory-stock.ofProductsSelected", {
                count: filteredProducts.length,
                count2: products.length,
                size: selectedProductIds.size,
              })}
            </div>
          </div>
        </div>
        <Button
          variant="outline"
          onClick={() => setColumnsOpen(true)}
          className="border-border bg-white shadow-sm dark:bg-slate-800/60"
          data-testid="customer-loading-columns-button"
        >
          <Columns3 className="me-2 h-4 w-4" />
          {t("factory-stock.columns")}
        </Button>
      </div>
      <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <SlidersHorizontal className="h-3.5 w-3.5" /> {t("factory-stock.searchFilters")}
      </div>
      <MobileFilters
        label={t("factory-stock.searchFilters")}
        quick={searchField}
        activeCount={
          [
            loadingFilter !== "ALL",
            categoryFilter !== "ALL",
            weightFilter !== "ALL",
            availableZeroFilter !== "SHOW_ZERO",
            availableNegativeFilter !== "SHOW_NEGATIVE",
          ].filter(Boolean).length
        }
        onClear={() => {
          setLoadingFilter("ALL");
          setCategoryFilter("ALL");
          setWeightFilter("ALL");
          setAvailableZeroFilter("SHOW_ZERO");
          setAvailableNegativeFilter("SHOW_NEGATIVE");
          setPage(1);
        }}
        data-testid="customer-loading-filters"
      >
        {(layout) => (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-[minmax(16rem,1.6fr)_repeat(5,minmax(8rem,1fr))]">
            {layout === "inline" && searchField}
            <Select
              value={loadingFilter}
              onValueChange={(v) => {
                setLoadingFilter(v as LoadingFilter);
                setPage(1);
              }}
            >
              <SelectTrigger {...STATUS_TRIGGER}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t("factory-stock.allStatuses")}</SelectItem>
                <SelectItem value="LOADED">{t("factory-stock.loaded2")}</SelectItem>
                <SelectItem value="NEVER_LOADED">{t("factory-stock.neverLoaded")}</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={categoryFilter}
              onValueChange={(v) => {
                setCategoryFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger {...CATEGORY_TRIGGER}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t("factory-stock.allCategories")}</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category} value={category}>
                    {category}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={weightFilter}
              onValueChange={(v) => {
                setWeightFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger {...WEIGHT_TRIGGER}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t("factory-stock.allWeights")}</SelectItem>
                {weights.map((weight) => (
                  <SelectItem key={weight} value={weight}>
                    {tNode("factory-stock.kg3", { weight: formatNumber(Number(weight), 2) })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={availableZeroFilter}
              onValueChange={(v) => {
                setAvailableZeroFilter(v as AvailableZeroFilter);
                setPage(1);
              }}
            >
              <SelectTrigger {...ZERO_STOCK_TRIGGER}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="SHOW_ZERO">{t("factory-stock.show0")}</SelectItem>
                <SelectItem value="HIDE_ZERO">{t("factory-stock.hide0")}</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={availableNegativeFilter}
              onValueChange={(v) => {
                setAvailableNegativeFilter(v as AvailableNegativeFilter);
                setPage(1);
              }}
            >
              <SelectTrigger {...NEGATIVE_STOCK_TRIGGER}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="SHOW_NEGATIVE">{t("factory-stock.showNegative")}</SelectItem>
                <SelectItem value="HIDE_NEGATIVE">{t("factory-stock.hideNegative")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </MobileFilters>
    </div>
  );
}

export function CustomerLoadingPagination({
  filteredProducts,
  pageCount,
  safePage,
  setPage,
}: Pick<ReturnType<typeof useCustomerLoadingState>, "filteredProducts" | "pageCount" | "safePage" | "setPage">) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <PaginationBar
      page={safePage}
      totalPages={pageCount}
      total={filteredProducts.length}
      pageSize={PAGE_SIZE}
      onPageChange={setPage}
      noun={t("factory-stock.products2")}
    />
  );
}

function ProductListSection({ filteredProducts }: { filteredProducts: CustomerLoadingProduct[] }) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="text-lg font-bold tracking-tight text-foreground dark:text-white">
        {t("factory-stock.productList")}
      </h2>
      <span className="rounded-full border border-violet-200 bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800 dark:border-violet-400/30 dark:bg-violet-500/20 dark:text-violet-200">
        {tNode("factory-stock.products", { count: formatNumber(filteredProducts.length) })}
      </span>
    </div>
  );
}
