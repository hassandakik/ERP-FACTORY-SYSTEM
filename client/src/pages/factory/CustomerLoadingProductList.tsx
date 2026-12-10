// Extracted from ./CustomerLoading.tsx
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { resolveAvailableStock } from "./customerLoadingAvailability";
import { formatDate, formatMoney, formatNumber } from "./customerLoadingFormat";
import {
  CustomerLoadingSection,
  CustomerLoadingProductToolbar,
  CustomerLoadingPagination,
} from "./CustomerLoadingProductToolbar";
import type { AvailableNegativeFilter } from "@/pages/factory/customerLoadingTypes";
import type { AvailableZeroFilter } from "@/pages/factory/customerLoadingTypes";
import type { CustomerLoadingProduct } from "@/pages/factory/customerLoadingTypes";
import type { LoadingFilter } from "@/pages/factory/customerLoadingTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { ColumnKey } from "@/pages/factory/customerLoadingTypes";
import type { useCustomerLoadingState } from "./useCustomerLoadingState";
import type { UseQueryResult } from "@tanstack/react-query";
import type { V5Data } from "@/pages/factory/factorystockallocationv5/types";
import type { RefObject } from "react";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";

export function CustomerLoadingProductList({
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
  allVisibleSelected,
  isColumnVisible,
  setDraftQuantities,
  setSelectedProductIds,
  visibleProducts,
  draftPrices,
  availableStockByCode,
  toggleProduct,
  mhd,
  setDraftPrices,
  stockAllocationQuery,
  setHistoryProduct,
  qtyRefs,
  draftQuantities,
  selectProductFromQuantity,
  moveQtyFocus,
  pageCount,
  safePage,
}: {
  availableNegativeFilter: AvailableNegativeFilter;
  availableZeroFilter: AvailableZeroFilter;
  categories: string[];
  categoryFilter: string;
  filteredProducts: CustomerLoadingProduct[];
  loadingFilter: LoadingFilter;
  products: CustomerLoadingProduct[];
  search: string;
  selectedProductIds: Set<number>;
  setAvailableNegativeFilter: Dispatch<SetStateAction<AvailableNegativeFilter>>;
  setAvailableZeroFilter: Dispatch<SetStateAction<AvailableZeroFilter>>;
  setCategoryFilter: Dispatch<SetStateAction<string>>;
  setColumnsOpen: Dispatch<SetStateAction<boolean>>;
  setLoadingFilter: Dispatch<SetStateAction<LoadingFilter>>;
  setPage: Dispatch<SetStateAction<number>>;
  setSearch: Dispatch<SetStateAction<string>>;
  setWeightFilter: Dispatch<SetStateAction<string>>;
  weightFilter: string;
  weights: string[];
  allVisibleSelected: boolean;
  isColumnVisible: (key: ColumnKey) => boolean;
  setDraftQuantities: Dispatch<SetStateAction<Record<number, string>>>;
  setSelectedProductIds: Dispatch<SetStateAction<Set<number>>>;
  visibleProducts: CustomerLoadingProduct[];
  draftPrices: Record<number, string>;
  availableStockByCode: Map<string, number>;
  toggleProduct: (product: CustomerLoadingProduct, checked: boolean) => void;
  mhd: ReturnType<typeof useCustomerLoadingState>["mhd"];
  setDraftPrices: Dispatch<SetStateAction<Record<number, string>>>;
  stockAllocationQuery: UseQueryResult<V5Data, Error>;
  setHistoryProduct: Dispatch<SetStateAction<CustomerLoadingProduct | null>>;
  qtyRefs: RefObject<Record<number, HTMLInputElement | null>>;
  draftQuantities: Record<number, string>;
  selectProductFromQuantity: (productId: number) => void;
  moveQtyFocus: (productId: number, direction: number) => void;
  pageCount: number;
  safePage: number;
}) {
  return (
    <Card className="overflow-hidden rounded-2xl border-slate-200/90 bg-white shadow-sm dark:border-slate-700/70 dark:bg-[hsl(var(--factory-hue)_45%_13%)]">
      <CustomerLoadingProductToolbar
        availableNegativeFilter={availableNegativeFilter}
        availableZeroFilter={availableZeroFilter}
        categories={categories}
        categoryFilter={categoryFilter}
        filteredProducts={filteredProducts}
        loadingFilter={loadingFilter}
        products={products}
        search={search}
        selectedProductIds={selectedProductIds}
        setAvailableNegativeFilter={setAvailableNegativeFilter}
        setAvailableZeroFilter={setAvailableZeroFilter}
        setCategoryFilter={setCategoryFilter}
        setColumnsOpen={setColumnsOpen}
        setLoadingFilter={setLoadingFilter}
        setPage={setPage}
        setSearch={setSearch}
        setWeightFilter={setWeightFilter}
        weightFilter={weightFilter}
        weights={weights}
      />

      <div className="max-h-[62vh] overflow-auto max-sm:max-h-none max-sm:overflow-visible bg-white dark:bg-[hsl(var(--factory-hue)_45%_13%)]">
        <MobileCardsTable className="w-full min-w-[1280px] border-collapse text-sm">
          <CustomerLoadingSection
            allVisibleSelected={allVisibleSelected}
            isColumnVisible={isColumnVisible}
            setDraftQuantities={setDraftQuantities}
            setSelectedProductIds={setSelectedProductIds}
            visibleProducts={visibleProducts}
          />
          <tbody>
            {visibleProducts.map((product) => {
              const selected = selectedProductIds.has(product.id);
              const rawPrice = draftPrices[product.id] ?? product.sellingPrice ?? "0";
              const availableStock = resolveAvailableStock(product, availableStockByCode);
              return (
                <tr
                  key={product.id}
                  className={`border-b border-slate-100 transition-colors last:border-b-0 hover:bg-blue-50/80 dark:border-slate-700/50 dark:hover:bg-blue-400/10 ${selected ? "bg-indigo-50 dark:bg-indigo-500/10" : "even:bg-slate-50/70 dark:even:bg-white/[0.025]"}`}
                  data-testid={`customer-loading-product-${product.id}`}
                >
                  <td className="sticky left-0 z-20 bg-inherit px-3 py-3">
                    <Checkbox
                      checked={selected}
                      onCheckedChange={(checked) => toggleProduct(product, Boolean(checked))}
                      aria-label={`Select ${product.name}`}
                    />
                  </td>
                  {isColumnVisible("articleCode") && (
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                      {product.articleCode || product.code}
                    </td>
                  )}
                  {isColumnVisible("product") && (
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      {mhd.nameFor(product.articleCode || product.code, product.name)}
                    </td>
                  )}
                  {isColumnVisible("arabicName") && (
                    <td className="px-4 py-3 text-right" dir="rtl">
                      {product.nameAr || "—"}
                    </td>
                  )}
                  {isColumnVisible("category") && (
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-medium text-blue-800 dark:border-blue-400/25 dark:bg-blue-400/10 dark:text-blue-200">
                        {product.categoryName || "—"}
                      </span>
                    </td>
                  )}
                  {isColumnVisible("weight") && (
                    <td className="px-4 py-3 text-right tabular-nums">
                      {product.weightPerBaleKg ? `${formatNumber(Number(product.weightPerBaleKg), 2)} kg` : "—"}
                    </td>
                  )}
                  {isColumnVisible("sellPrice") && (
                    <td className="px-4 py-2 text-right">
                      {selected ? (
                        <Input
                          value={rawPrice}
                          onChange={(e) => setDraftPrices((current) => ({ ...current, [product.id]: e.target.value }))}
                          inputMode="decimal"
                          className="ml-auto h-8 w-24 text-right tabular-nums"
                          aria-label={`Price for ${product.name}`}
                        />
                      ) : (
                        <span className="tabular-nums">{formatMoney(product.sellingPrice)}</span>
                      )}
                    </td>
                  )}
                  {isColumnVisible("availableStock") && (
                    <td
                      className={`px-4 py-3 text-right font-medium tabular-nums ${availableStock !== null && availableStock < 0 ? "text-destructive" : ""}`}
                    >
                      {stockAllocationQuery.isLoading
                        ? "…"
                        : availableStock === null
                          ? "—"
                          : formatNumber(availableStock)}
                    </td>
                  )}
                  {isColumnVisible("status") && (
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        className="text-left"
                        onClick={() => product.loadingStatus === "LOADED" && setHistoryProduct(product)}
                        disabled={product.loadingStatus !== "LOADED"}
                      >
                        {product.loadingStatus === "LOADED" ? (
                          <Badge
                            variant="secondary"
                            className="cursor-pointer border border-emerald-200 bg-emerald-100 font-semibold text-emerald-800 hover:bg-emerald-200 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200 dark:hover:bg-emerald-400/25"
                          >
                            Loaded · {product.loadingCount}
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-600 dark:bg-slate-700/40 dark:text-slate-300"
                          >
                            Never loaded
                          </Badge>
                        )}
                      </button>
                    </td>
                  )}
                  {isColumnVisible("totalLoaded") && (
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {formatNumber(product.totalBalesLoaded)}
                    </td>
                  )}
                  {isColumnVisible("totalKg") && (
                    <td className="px-4 py-3 text-right tabular-nums">{formatNumber(product.totalKgLoaded, 1)}</td>
                  )}
                  {isColumnVisible("lastLoaded") && (
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                      {formatDate(product.lastLoadedAt)}
                    </td>
                  )}
                  {isColumnVisible("qty") && (
                    <td className="px-4 py-2 text-right">
                      <Input
                        ref={(node) => {
                          qtyRefs.current[product.id] = node;
                        }}
                        inputMode="numeric"
                        min={0}
                        value={draftQuantities[product.id] ?? ""}
                        onChange={(e) => {
                          const value = e.target.value.replace(/[^0-9]/g, "");
                          setDraftQuantities((current) => ({ ...current, [product.id]: value }));
                          if (Number(value) > 0) selectProductFromQuantity(product.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === "ArrowDown") {
                            e.preventDefault();
                            moveQtyFocus(product.id, 1);
                          } else if (e.key === "ArrowUp") {
                            e.preventDefault();
                            moveQtyFocus(product.id, -1);
                          }
                        }}
                        placeholder="0"
                        className="ml-auto h-8 w-20 text-right tabular-nums"
                        aria-label={`Quantity for ${product.name}`}
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </MobileCardsTable>
        {filteredProducts.length === 0 && (
          <div className="p-10 text-center text-sm text-muted-foreground">No products match the current filters.</div>
        )}
      </div>
      <CustomerLoadingPagination
        filteredProducts={filteredProducts}
        pageCount={pageCount}
        safePage={safePage}
        setPage={setPage}
      />
    </Card>
  );
}
