import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { LocationSalesTransactions } from "./LocationSalesTransactions";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { PosCustomerSalesDialog } from "./PosCustomerSalesDialog";
import { useSalesSectionPanelState } from "./useSalesSectionPanelState";
import { SalesSectionPanelCardSection } from "./SalesSectionPanelCardSection";
import { FactoryPosSalesCard } from "./FactoryPosSalesCard";
import { SalesByLocationCard } from "./SalesSectionPanelCards";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

export function SalesSectionPanel({ analytics }: { analytics: AnalyticsLegacyState }) {
  const state = useSalesSectionPanelState({ analytics });
  if (state.activeSection !== "sales") return null;
  if (state.appMode !== "factory")
    return (
      <>
        <SalesByLocationCard analytics={analytics} />
        <LocationSalesDialog analytics={analytics} />
      </>
    );
  return (
    <>
      {/* ── Customer orders grouped by customer ─────────────── */}
      <SalesSectionPanelCardSection {...state} />

      {/* ── Factory POS ──────────────────────────────────── */}
      <FactoryPosSalesCard {...state} />
      <PosCustomerSalesDialog
        customer={state.selectedPosCustomer}
        onClose={() => state.setSelectedPosCustomer(null)}
        startDate={state.periodFilter.fromDate}
        endDate={state.periodFilter.toDate}
        formatAmount={state.formatAmount}
        formatDisplayDate={state.formatDisplayDate}
      />
    </>
  );
}

/** ERP Sales Analytics: the transactions behind one location's total, with its own period. */
function LocationSalesDialog({ analytics }: { analytics: AnalyticsLegacyState }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const { detailsPeriod, salesData, selectedLocationForDetails, setDetailsPeriod, setSelectedLocationForDetails } =
    analytics;
  return (
    <Dialog
      open={selectedLocationForDetails !== null}
      onOpenChange={(open) => !open && setSelectedLocationForDetails(null)}
    >
      <DialogContent className="w-[95vw] max-w-4xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>
            {t("analytics.salesDetailsLabel")}{" "}
            {salesData.find((l) => l.locationId === selectedLocationForDetails)?.locationName}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4 overflow-hidden flex-1 min-h-0">
          <Select value={detailsPeriod} onValueChange={setDetailsPeriod}>
            <SelectTrigger className="w-full sm:w-[180px]" aria-label={t("analytics.period")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("analytics.allTimeLabel")}</SelectItem>
              <SelectItem value="today">{t("analytics.today")}</SelectItem>
              <SelectItem value="month">{t("analytics.month")}</SelectItem>
              <SelectItem value="year">{t("analytics.year")}</SelectItem>
            </SelectContent>
          </Select>
          <LocationSales analytics={analytics} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function LocationSales({ analytics }: { analytics: AnalyticsLegacyState }) {
  const { t } = useModuleTranslation(analyticsCatalog);
  const {
    detailsPeriod,
    formatDisplayDate,
    selectedCompany,
    selectedLocationForDetails,
    setSelectedLocationForDetails,
    transactions,
  } = analytics;
  if (analytics.transactionsLoading)
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    );
  if (analytics.transactionsFailed)
    return <ErrorState onAction={() => void analytics.refetchTransactions()} actionLabel={t("analytics.tryAgain")} />;
  if (transactions.length === 0) return <EmptyState title={t("analytics.noTransactionsFound")} />;
  return (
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
  );
}
