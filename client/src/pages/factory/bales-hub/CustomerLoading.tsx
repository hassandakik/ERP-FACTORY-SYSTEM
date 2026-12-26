import { Loader2, ShoppingCart, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CustomerLoadingSummaryCards } from "./CustomerLoadingSummaryCards";
import { CustomerLoadingColumnsDialog } from "./CustomerLoadingColumnsDialog";
import { CustomerLoadingProformaDialog } from "./CustomerLoadingProformaDialog";
import { CustomerLoadingHistoryDialog } from "./CustomerLoadingHistoryDialog";
import { formatMoney, formatNumber } from "../shared/customerLoadingFormat";
import { COLUMN_OPTIONS } from "./customerLoadingTypes";
import { useCustomerLoadingState } from "./useCustomerLoadingState";
import { CustomerLoadingCardSection } from "./CustomerLoadingCardSection";
import { CustomerLoadingProductList } from "./CustomerLoadingProductList";
import { phoneActionBarClasses } from "@/components/ui/phone-action-bar";
import { cn } from "@/lib/utils";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export default function CustomerLoading() {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const {
    allVisibleSelected,
    availableNegativeFilter,
    availableStockByCode,
    availableZeroFilter,
    canCreateProforma,
    categories,
    categoryFilter,
    columnsOpen,
    createProformaMutation,
    customerId,
    customersQuery,
    draftPrices,
    draftQuantities,
    filteredProducts,
    hasInvalidSelectedLine,
    historyProduct,
    historyQuery,
    isColumnVisible,
    loadingFilter,
    loadingQuery,
    mhd,
    pageCount,
    previewOpen,
    products,
    proformaDestination,
    proformaName,
    qtyRefs,
    resetFilters,
    resetSelection,
    safePage,
    search,
    selectProductFromQuantity,
    selectedProductIds,
    selectedTotals,
    setAvailableNegativeFilter,
    setAvailableZeroFilter,
    setCategoryFilter,
    setColumnsOpen,
    setCustomerId,
    setDraftPrices,
    setDraftQuantities,
    setHistoryProduct,
    setLoadingFilter,
    setPage,
    setPreviewOpen,
    setProformaDestination,
    setProformaName,
    setSearch,
    setSelectedProductIds,
    setVisibleColumns,
    setWeightFilter,
    stockAllocationQuery,
    summary,
    toast,
    toggleColumn,
    toggleProduct,
    validSelectedLines,
    visibleColumns,
    visibleProducts,
    weightFilter,
    weights,
  } = useCustomerLoadingState();
  function openPreview() {
    if (validSelectedLines.length === 0 || hasInvalidSelectedLine) {
      toast({
        title: t("factory-stock.checkSelectedProducts"),
        description: t("factory-stock.everySelectedProductNeeds"),
        variant: "destructive",
      });
      return;
    }
    if (!proformaName.trim())
      setProformaName(`${loadingQuery.data?.customer.legalName || "Customer"} - ${getAppDate()}`);
    setPreviewOpen(true);
  }
  function moveQtyFocus(productId: number, direction: number) {
    const index = visibleProducts.findIndex((product) => product.id === productId);
    const next = visibleProducts[index + direction];
    if (!next) return;
    const input = qtyRefs.current[next.id];
    input?.focus();
    input?.select();
  }

  return (
    <div
      className="mx-auto flex w-full max-w-[1800px] flex-col gap-5 p-4 pb-24 md:p-6 md:pb-24"
      data-testid="customer-loading-page"
    >
      {/* Rendered as the Bales hub "Customer Loading" tab; the hub PageHeader titles the page. */}

      <CustomerLoadingCardSection
        customerId={customerId}
        customersQuery={customersQuery}
        loadingQuery={loadingQuery}
        resetFilters={resetFilters}
        resetSelection={resetSelection}
        setCustomerId={setCustomerId}
        setHistoryProduct={setHistoryProduct}
        setLoadingFilter={setLoadingFilter}
        setPage={setPage}
        setProformaName={setProformaName}
      />

      {!customerId ? (
        <Card>
          <CardContent className="flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-2xl bg-blue-50 p-8 text-center dark:bg-[hsl(var(--factory-hue)_56%_16%)] ">
            <div className="rounded-full bg-muted p-4">
              <UsersRound className="h-7 w-7 text-muted-foreground" />
            </div>
            <div>
              <div className="font-medium">{t("factory-stock.chooseACustomer")}</div>
              <div className="mt-1 text-sm text-muted-foreground">{t("factory-stock.theirLoadedAndNever")}</div>
            </div>
          </CardContent>
        </Card>
      ) : loadingQuery.isLoading ? (
        <div className="flex min-h-[320px] items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
        </div>
      ) : loadingQuery.isError ? (
        <Card>
          <CardContent className="p-6 text-sm text-destructive">{(loadingQuery.error as Error).message}</CardContent>
        </Card>
      ) : (
        <>
          <CustomerLoadingSummaryCards summary={summary} formatNumber={formatNumber} />

          <CustomerLoadingProductList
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
            allVisibleSelected={allVisibleSelected}
            isColumnVisible={isColumnVisible}
            setDraftQuantities={setDraftQuantities}
            setSelectedProductIds={setSelectedProductIds}
            visibleProducts={visibleProducts}
            draftPrices={draftPrices}
            availableStockByCode={availableStockByCode}
            toggleProduct={toggleProduct}
            mhd={mhd}
            setDraftPrices={setDraftPrices}
            stockAllocationQuery={stockAllocationQuery}
            setHistoryProduct={setHistoryProduct}
            qtyRefs={qtyRefs}
            draftQuantities={draftQuantities}
            selectProductFromQuantity={selectProductFromQuantity}
            moveQtyFocus={moveQtyFocus}
            pageCount={pageCount}
            safePage={safePage}
          />
        </>
      )}

      {selectedProductIds.size > 0 && (
        <div
          data-phone-action-bar="true"
          className={cn(
            phoneActionBarClasses,
            "border-indigo-300 bg-white/95 px-4 shadow-2xl backdrop-blur-md dark:border-indigo-500/40 dark:bg-[hsl(var(--factory-hue)_49%_15%)]/95 md:start-(--sidebar-width,0px)"
          )}
        >
          <div className="mx-auto flex max-w-[1800px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <span>{tNode("factory-stock.readyProducts", { lines: <strong>{selectedTotals.lines}</strong> })}</span>
              <span>
                {tNode("factory-stock.bales", { quantity: <strong>{formatNumber(selectedTotals.quantity)}</strong> })}
              </span>
              <span>{tNode("factory-stock.kg", { kg: <strong>{formatNumber(selectedTotals.kg, 1)}</strong> })}</span>
              <span>
                {tNode("factory-stock.total", { amount: <strong>{formatMoney(selectedTotals.amount)}</strong> })}
              </span>
              {hasInvalidSelectedLine && (
                <span className="text-destructive">{t("factory-stock.fixSelectedLinesBefore")}</span>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={resetSelection}>
                {t("factory-stock.clear")}
              </Button>
              {canCreateProforma && (
                <Button onClick={openPreview} disabled={validSelectedLines.length === 0 || hasInvalidSelectedLine}>
                  <ShoppingCart className="me-2 h-4 w-4" />
                  {t("factory-stock.createProforma")}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      <CustomerLoadingColumnsDialog
        open={columnsOpen}
        onOpenChange={setColumnsOpen}
        visibleColumns={visibleColumns}
        onToggleColumn={toggleColumn}
        onShowAll={() => setVisibleColumns(new Set(COLUMN_OPTIONS.map((column) => column.key)))}
      />

      <CustomerLoadingProformaDialog
        open={canCreateProforma && previewOpen}
        onOpenChange={setPreviewOpen}
        customerName={loadingQuery.data?.customer.legalName}
        proformaName={proformaName}
        onProformaNameChange={setProformaName}
        destination={proformaDestination}
        onDestinationChange={setProformaDestination}
        lines={validSelectedLines}
        totals={selectedTotals}
        isPending={createProformaMutation.isPending}
        onCreate={() => createProformaMutation.mutate()}
      />

      <CustomerLoadingHistoryDialog
        product={historyProduct}
        onClose={() => setHistoryProduct(null)}
        customerName={loadingQuery.data?.customer.legalName}
        isLoading={historyQuery.isLoading}
        isError={historyQuery.isError}
        error={historyQuery.error as Error | null}
        data={historyQuery.data}
      />
    </div>
  );
}
