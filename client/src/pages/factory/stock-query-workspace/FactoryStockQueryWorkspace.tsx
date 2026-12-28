import { ExportButton } from "@/components/export/ReportExportMenu";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { MobileFilters } from "@/components/ui/mobile-filters";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { FilterX } from "lucide-react";
import { exportCsv, label, useFactoryStockQueryWorkspaceState } from "./useFactoryStockQueryWorkspaceState";
import { SelectContent, SelectTrigger, SelectValue, Select, SelectItem } from "@/components/ui/select";
import { FactoryStockQuerySalesPanel } from "./FactoryStockQuerySalesPanel";
import { FactoryRefSacReportPanel } from "./FactoryRefSacReportPanel";
import { StockQueryLocationFilter } from "./StockQueryLocationFilter";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText, FactoryStockMessage } from "@/i18n/catalog/factory-stock";

export default function FactoryStockQueryWorkspace() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const {
    category,
    clear,
    container,
    customer,
    data,
    dateDisplay,
    displayedProducts,
    error,
    from,
    isFetching,
    isLoading,
    itemSales,
    filterScope,
    location,
    maxTrend,
    mhd,
    navigate,
    periodPreset,
    products,
    refetch,
    sales,
    search,
    selected,
    selectedId,
    setCategory,
    setContainer,
    setCustomer,
    setLocation,
    setPeriod,
    setSearch,
    setSelectedId,
    setSort,
    setVisible,
    sort,
    to,
    totalBales,
    totalSalesValue,
    totalSold,
    totalSoldKg,
    totalStock,
    trend,
    visible,
  } = useFactoryStockQueryWorkspaceState();

  const periodFilter = (
    <div className="sm:col-span-2">
      <span className={label}>{t("factory-stock.salesPeriod")}</span>
      <ReportPeriodFilter value={{ fromDate: from, toDate: to, preset: periodPreset }} onChange={setPeriod} />
    </div>
  );
  const salesTotals = { totalBales, totalSalesValue, totalSold, totalSoldKg, totalStock };
  return (
    <main className="space-y-5 p-3 sm:p-5 lg:p-6" data-testid="factory-stock-query-workspace">
      {renderStockQueryFactory()}

      <section className="rounded-2xl border bg-card p-4 shadow-sm" aria-label={t("factory-stock.stockQueryFilters")}>
        <MobileFilters
          label={t("factory-stock.stockQueryFilters")}
          primary={periodFilter}
          activeCount={[category, location, customer, container].filter(Boolean).length}
          onClear={clear}
          data-testid="stock-query-filters"
        >
          {(layout) => (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {layout === "inline" && periodFilter}
              <label>
                <span className={label}>{t("factory-stock.category")}</span>
                <CategorySelect category={category} setCategory={setCategory} data={data} />
              </label>
              <StockQueryLocationFilter locations={data?.locations ?? []} value={location} onChange={setLocation} />
              <label>
                <span className={label}>{t("factory-stock.customerSales")}</span>
                <Select value={customer || "__all__"} onValueChange={(v) => setCustomer(v === "__all__" ? "" : v)}>
                  <SelectTrigger
                    className="h-10 w-full min-w-0 rounded-lg shadow-sm"
                    aria-label={t("factory-stock.customerSales")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">{t("factory-stock.allCustomers")}</SelectItem>
                    {data?.customers.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <label>
                <span className={label}>{t("factory-stock.containerSales")}</span>
                <Select value={container || "__all__"} onValueChange={(v) => setContainer(v === "__all__" ? "" : v)}>
                  <SelectTrigger
                    className="h-10 w-full min-w-0 rounded-lg shadow-sm"
                    aria-label={t("factory-stock.containerSales")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">{t("factory-stock.allContainers")}</SelectItem>
                    {data?.containers.map((c) => (
                      <SelectItem key={c} value={String(c)}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            </div>
          )}
        </MobileFilters>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={clear} size="sm">
            <FilterX className="me-1.5 h-4 w-4" /> {t("factory-stock.clearFilters")}
          </Button>
          <Button variant="outline" size="sm" onClick={voidAsync(() => refetch())} disabled={isFetching}>
            {t("factory-stock.refresh")}
          </Button>
          <ExportButton
            kind="csv"
            variant="outline"
            size="sm"
            onClick={() =>
              exportCsv([
                [
                  factoryStockText("factory-stock.date"),
                  factoryStockText("factory-stock.customer"),
                  factoryStockText("factory-stock.product"),
                  factoryStockText("factory-stock.invoice"),
                  factoryStockText("factory-stock.container"),
                  factoryStockText("factory-stock.qtyBales"),
                  factoryStockText("factory-stock.weightKg"),
                  factoryStockText("factory-stock.priceBale"),
                  factoryStockText("factory-stock.total2"),
                ],
                ...sales.map((s) => [
                  s.date,
                  s.customerName,
                  data?.products.find((p) => p.id === s.productId)?.name ?? "",
                  s.invoiceNumber,
                  s.containerNumber ?? "",
                  s.qty,
                  s.kg,
                  s.pricePerBale.toFixed(2),
                  s.total.toFixed(2),
                ]),
              ])
            }
            disabled={!sales.length}
          />
          <span className="ms-auto text-xs text-muted-foreground">{t("factory-stock.inventoryIsCurrentDate")}</span>
        </div>
      </section>

      <FactoryRefSacReportPanel
        source="stock-query"
        locationId={location}
        categoryId={category}
        customerId={customer}
        from={from}
        to={to}
        search={search}
        container={container}
      />

      {error ? (
        <Card>
          <CardContent className="space-y-3 py-8 text-center text-sm text-destructive">
            {t("factory-stock.couldNotLoadStock")}{" "}
            <Button variant="outline" onClick={voidAsync(() => refetch())}>
              {t("factory-stock.retry")}
            </Button>
          </CardContent>
        </Card>
      ) : isLoading || !data ? (
        <div className="grid gap-3 md:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : (
        <FactoryStockQuerySalesPanel
          sales={sales}
          {...salesTotals}
          displayedProducts={displayedProducts}
          from={from}
          mhd={mhd}
          products={products}
          search={search}
          selectedId={selectedId}
          setSearch={setSearch}
          setSelectedId={setSelectedId}
          setSort={setSort}
          setVisible={setVisible}
          sort={sort}
          to={to}
          visible={visible}
          dateDisplay={dateDisplay}
          data={data}
          selected={selected}
          navigate={navigate}
          maxTrend={maxTrend}
          trend={trend}
          itemSales={itemSales}
          filterScope={filterScope}
        />
      )}
    </main>
  );
}

function CategorySelect({
  category,
  setCategory,
  data,
}: {
  category: ReturnType<typeof useFactoryStockQueryWorkspaceState>["category"];
  setCategory: ReturnType<typeof useFactoryStockQueryWorkspaceState>["setCategory"];
  data: ReturnType<typeof useFactoryStockQueryWorkspaceState>["data"];
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Select value={category || "__all__"} onValueChange={(v) => setCategory(v === "__all__" ? "" : v)}>
      <SelectTrigger className="h-10 w-full min-w-0 rounded-lg shadow-sm" aria-label={t("factory-stock.category")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all__">{t("factory-stock.allCategories")}</SelectItem>
        {data?.categories.map((c) => (
          <SelectItem key={c.id} value={String(c.id)}>
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function renderStockQueryFactory() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <PageHeader
        title={factoryStockText("factory-stock.stockQueryFactory")}
        subtitle={factoryStockText("factory-stock.ordinaryBaleInventoryAnd")}
      />
      <span className="rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
        <FactoryStockMessage k="factory-stock.readOnlyFactory" />
      </span>
    </div>
  );
}
