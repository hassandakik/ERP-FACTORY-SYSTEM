import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { PosCustomerSalesDialog } from "./PosCustomerSalesDialog";
import { useSalesSectionPanelState } from "./useSalesSectionPanelState";
import { SalesSectionPanelCardSection } from "./SalesSectionPanelCardSection";
import { FactoryPosSalesCard, SalesByLocationCard } from "./SalesSectionPanelCards";
import { EmptyState } from "@/components/ui/page-state";
import { LocationSalesTransactions } from "./LocationSalesTransactions";

export function SalesSectionPanel(props: { analytics: AnalyticsLegacyState }) {
  const {
    activeSection,
    appMode,
    detailsPeriod,
    expandedOrderCustomers,
    factoryCustomerOrderAnalytics,
    factoryCustomerOrderAnalyticsError,
    factoryOrderDestination,
    factoryOrderIncludeCharges,
    factoryOrderPage,
    factoryOrderStatus,
    factoryPosSummary,
    formatAmount,
    formatDisplayDate,
    loadingFactoryCustomerOrders,
    loadingFactoryPos,
    navigate,
    periodFilter,
    rangeEnd,
    rangeStart,
    salesData,
    salesLoading,
    selectedLocationForDetails,
    selectedPeriod,
    selectedPosCustomer,
    setDetailsPeriod,
    setFactoryOrderDestination,
    setFactoryOrderIncludeCharges,
    setFactoryOrderPage,
    setFactoryOrderStatus,
    setRangeEnd,
    setRangeStart,
    setSelectedLocationForDetails,
    setSelectedPeriod,
    setSelectedPosCustomer,
    toggleOrderCustomer,
    transactions,
    transactionsLoading,
  } = useSalesSectionPanelState(props);
  const { selectedCompany } = props.analytics;

  return (
    <>
      {activeSection === "sales" && (
        <>
          {appMode === "factory" ? (
            <>
              {/* ── Customer orders grouped by customer ─────────────── */}
              <SalesSectionPanelCardSection
                expandedOrderCustomers={expandedOrderCustomers}
                factoryCustomerOrderAnalytics={factoryCustomerOrderAnalytics}
                factoryCustomerOrderAnalyticsError={factoryCustomerOrderAnalyticsError}
                factoryOrderDestination={factoryOrderDestination}
                factoryOrderIncludeCharges={factoryOrderIncludeCharges}
                factoryOrderPage={factoryOrderPage}
                factoryOrderStatus={factoryOrderStatus}
                formatAmount={formatAmount}
                formatDisplayDate={formatDisplayDate}
                loadingFactoryCustomerOrders={loadingFactoryCustomerOrders}
                navigate={navigate}
                setFactoryOrderDestination={setFactoryOrderDestination}
                setFactoryOrderIncludeCharges={setFactoryOrderIncludeCharges}
                setFactoryOrderPage={setFactoryOrderPage}
                setFactoryOrderStatus={setFactoryOrderStatus}
                toggleOrderCustomer={toggleOrderCustomer}
              />

              {/* ── Factory POS ──────────────────────────────────── */}
              <FactoryPosSalesCard
                factoryPosSummary={factoryPosSummary}
                formatAmount={formatAmount}
                loadingFactoryPos={loadingFactoryPos}
                setSelectedPosCustomer={setSelectedPosCustomer}
              />

              <PosCustomerSalesDialog
                customer={selectedPosCustomer}
                onClose={() => setSelectedPosCustomer(null)}
                startDate={periodFilter.fromDate}
                endDate={periodFilter.toDate}
                formatAmount={formatAmount}
                formatDisplayDate={formatDisplayDate}
              />
            </>
          ) : (
            <SalesByLocationCard
              formatAmount={formatAmount}
              rangeEnd={rangeEnd}
              rangeStart={rangeStart}
              salesData={salesData}
              salesLoading={salesLoading}
              selectedPeriod={selectedPeriod}
              setRangeEnd={setRangeEnd}
              setRangeStart={setRangeStart}
              setSelectedLocationForDetails={setSelectedLocationForDetails}
              setSelectedPeriod={setSelectedPeriod}
            />
          )}

          {/* Sales Details Dialog (ERP only) */}
          {appMode !== "factory" && (
            <Dialog
              open={selectedLocationForDetails !== null}
              onOpenChange={(open) => !open && setSelectedLocationForDetails(null)}
            >
              <DialogContent className="w-[95vw] max-w-4xl max-h-[85vh] overflow-hidden flex flex-col">
                <DialogHeader>
                  <DialogTitle>
                    Sales Details - {salesData.find((l) => l.locationId === selectedLocationForDetails)?.locationName}
                  </DialogTitle>
                </DialogHeader>

                <div className="flex flex-col gap-4 overflow-hidden flex-1 min-h-0">
                  <Select value={detailsPeriod} onValueChange={setDetailsPeriod}>
                    <SelectTrigger className="w-full sm:w-[180px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Time</SelectItem>
                      <SelectItem value="today">Today</SelectItem>
                      <SelectItem value="month">This Month</SelectItem>
                      <SelectItem value="year">This Year</SelectItem>
                    </SelectContent>
                  </Select>

                  {transactionsLoading ? (
                    <div className="space-y-3">
                      {[1, 2, 3].map((i) => (
                        <Skeleton key={i} className="h-14 w-full" />
                      ))}
                    </div>
                  ) : transactions.length === 0 ? (
                    <EmptyState title="No transactions found" />
                  ) : (
                    <LocationSalesTransactions
                      transactions={transactions}
                      scope={JSON.stringify([selectedCompany?.id ?? null, selectedLocationForDetails, detailsPeriod])}
                      formatDisplayDate={formatDisplayDate}
                      onOpenDay={(voucherDate) => {
                        const params = new URLSearchParams();
                        params.set("displayDate", formatDisplayDate(voucherDate));
                        params.set("grouping", "daily");
                        params.set("startDate", voucherDate);
                        params.set("endDate", voucherDate);
                        if (selectedLocationForDetails !== null && selectedLocationForDetails !== -1) {
                          params.set("locationId", String(selectedLocationForDetails));
                        }
                        setSelectedLocationForDetails(null);
                        window.open(`/sales-report/detail?${params.toString()}`, "_blank");
                      }}
                    />
                  )}
                </div>
              </DialogContent>
            </Dialog>
          )}
        </>
      )}
    </>
  );
}
