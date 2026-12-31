import { formatDateTime } from "@/lib/format";
import { History } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MobileFilters } from "@/components/ui/mobile-filters";
import { SearchField } from "@/components/ui/search-field";
import { Label } from "@/components/ui/label";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RetailHistoryActions } from "./RetailHistoryActions";
import { RetailNav } from "./RetailNav";
import { SaleBreakdown } from "./SaleBreakdown";
import { useRetailSalesHistoryState } from "./useRetailSalesHistoryState";
import { PaginationBar } from "@/components/PaginationBar";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { RetailSalesHistoryColumnFilter } from "./RetailSalesHistoryColumnFilter";
import { retailSalesHistoryHeaderFields } from "@shared/retailSalesHistoryHeaderFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { CustomerPurchaseHistory } from "./CustomerPurchaseHistory";

import { type Dispatch, type SetStateAction } from "react";

/**
 * Retail history workspace: find any past sale by receipt number, customer, item/barcode or date,
 * and inspect one customer's purchases, receipts, returns and exchanges.
 */
export default function RetailSalesHistory() {
  const { t } = useModuleTranslation(retailCatalog);

  const state = useRetailSalesHistoryState();
  const {
    retailEnabled,
    filters,
    setFilters,
    setSubmittedFilters,
    submittedFilters,
    customer,
    locationsQuery,
    historyQuery,
  } = state;

  const historyActions = {
    draft: filters,
    submitted: submittedFilters,
    submit: setSubmittedFilters,
    customer,
    headerFilters: state.headerFilters,
  };
  if (!retailEnabled) return null;

  const sales = historyQuery.data?.items ?? [];

  const receiptField = (
    <div>
      <Label htmlFor="retail-history-receipt">{t("retail.retailSalesHistory.receipt")}</Label>
      <Input
        id="retail-history-receipt"
        value={filters.receipt}
        onChange={(event) => setFilters((current) => ({ ...current, receipt: event.target.value }))}
        placeholder="123, #123, R-000123"
        data-testid="retail-history-receipt"
      />
    </div>
  );

  const renderErrorState = () =>
    historyQuery.isError && !historyQuery.data ? (
      <ErrorState
        onAction={() => void historyQuery.refetch()}
        actionLabel={t("retail.tryAgain")}
        className="p-6 2xl:col-span-2"
      />
    ) : (
      (submittedFilters || customer) &&
      !historyQuery.isLoading &&
      !sales.length && (
        <EmptyState title={t("retail.retailSalesHistory.noSalesMatchThoseFilters")} className="p-6 2xl:col-span-2" />
      )
    );
  return (
    <div className="flex w-full min-w-0 max-w-full flex-col gap-4 p-3 pb-24 md:p-5 xl:pb-5">
      <RetailNav />
      <PageHeader
        title={t("retail.retailSalesHistory.salesCustomerHistory")}
        icon={<History className="h-6 w-6" />}
        subtitle={t("retail.searchOldReceiptsBy")}
      />

      <CustomerPurchaseHistory state={state} />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">{t("retail.retailSalesHistory.findASale")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <MobileFilters
            label={t("retail.retailSalesHistory.findASale")}
            quick={receiptField}
            activeCount={
              [filters.search, filters.barcode, filters.dateFrom || filters.dateTo, filters.locationId !== ""].filter(
                Boolean
              ).length
            }
            onClear={() =>
              setFilters((current) => ({
                ...current,
                search: "",
                barcode: "",
                dateFrom: "",
                dateTo: "",
                locationId: "",
              }))
            }
            data-testid="retail-history-filters"
          >
            {(layout) => (
              <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {layout === "inline" && receiptField}
                <div>
                  <Label htmlFor="retail-history-item">{t("retail.retailSalesHistory.itemNameSku")}</Label>
                  <SearchField
                    id="retail-history-item"
                    value={filters.search}
                    onValueChange={(value) => setFilters((current) => ({ ...current, search: value }))}
                    placeholder={t("retail.retailSalesHistory.searchItems")}
                  />
                </div>
                <div>
                  <Label htmlFor="retail-history-barcode">{t("retail.retailSalesHistory.barcode")}</Label>
                  <Input
                    id="retail-history-barcode"
                    value={filters.barcode}
                    onChange={(event) => setFilters((current) => ({ ...current, barcode: event.target.value }))}
                  />
                </div>
                <SalesPeriodFilter filters={filters} setFilters={setFilters} />
                <div>
                  <Label htmlFor="retail-history-location">{t("retail.retailSalesHistory.location")}</Label>
                  <Select
                    value={filters.locationId === "" ? "__all__" : String(filters.locationId)}
                    onValueChange={(v) =>
                      setFilters((current) => ({
                        ...current,
                        locationId: v !== "__all__" ? Number(v) : "",
                      }))
                    }
                  >
                    <SelectTrigger id="retail-history-location" className="h-10 w-full px-2 text-sm">
                      <SelectValue placeholder={t("retail.retailSalesHistory.allLocations")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__all__">{t("retail.retailSalesHistory.allLocations")}</SelectItem>
                      {(locationsQuery.data ?? [])
                        .filter((location) => location.id > 0)
                        .map((location) => (
                          <SelectItem key={location.id} value={String(location.id)}>
                            {location.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
          </MobileFilters>
          <RetailHistoryActions {...historyActions} />
        </CardContent>
      </Card>

      {(submittedFilters || customer) && (
        <PhoneFilterRow
          className="rounded-md border bg-card p-2"
          role="toolbar"
          aria-label={t("retail.retailSalesHistory.salesHistoryColumnControls")}
        >
          {retailSalesHistoryHeaderFields.map((field) => (
            <RetailSalesHistoryColumnFilter key={field} state={state} field={field} />
          ))}
        </PhoneFilterRow>
      )}
      <div className="grid min-w-0 gap-4 2xl:grid-cols-2">
        {(submittedFilters || customer) && historyQuery.isLoading && (
          <LoadingState title={t("retail.salesHistory.loading")} className="2xl:col-span-2" />
        )}
        {sales.map((sale) => (
          <RetailHistorySaleCard key={sale.id} sale={sale} />
        ))}
        {renderErrorState()}
      </div>
      {historyQuery.data && historyQuery.data.totalPages > 1 && (
        <PaginationBar
          {...historyQuery.pager}
          totalPages={historyQuery.data.totalPages}
          total={historyQuery.data.total}
          pageSize={historyQuery.data.pageSize}
          noun={t("retail.sales")}
        />
      )}
    </div>
  );
}

function SalesPeriodFilter({
  filters,
  setFilters,
}: {
  filters: {
    receipt: string;
    search: string;
    barcode: string;
    dateFrom: string;
    dateTo: string;
    locationId: number | "";
  };
  setFilters: Dispatch<
    SetStateAction<{
      receipt: string;
      search: string;
      barcode: string;
      dateFrom: string;
      dateTo: string;
      locationId: number | "";
    }>
  >;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div className="sm:col-span-2">
      <Label>{t("retail.retailSalesHistory.period")}</Label>
      <ReportPeriodFilter
        value={{
          fromDate: filters.dateFrom,
          toDate: filters.dateTo,
          preset: filters.dateFrom || filters.dateTo ? "custom" : "all_time",
        }}
        onChange={(v) => setFilters((current) => ({ ...current, dateFrom: v.fromDate, dateTo: v.toDate }))}
        data-testid="retail-history-period"
      />
    </div>
  );
}

function RetailHistorySaleCard({ sale }: { sale: Parameters<typeof SaleBreakdown>[0]["sale"] }) {
  return (
    <Card className="min-w-0 overflow-hidden" data-testid="retail-history-sale">
      <CardHeader className="border-b bg-muted/20 pb-3">
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
          <span data-no-translate>Sale #{sale.id}</span>
          <span className="text-sm font-normal text-muted-foreground">{formatDateTime(sale.createdAt)}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="min-w-0 space-y-3 pt-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-no-translate>
          <span>{sale.customerName || "Walk-in"}</span>
          <Badge variant={sale.status === "completed" ? "success" : sale.status === "returned" ? "warning" : "muted"}>
            {sale.status}
          </Badge>
          {sale.approvedByName && <span>Approved by {sale.approvedByName}</span>}
        </div>
        <SaleBreakdown sale={sale} />
      </CardContent>
    </Card>
  );
}
