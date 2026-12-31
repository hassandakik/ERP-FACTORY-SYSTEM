import { hasCompanyRule } from "@shared/companyRules";
import { LubumbashiManagementOpening } from "./LubumbashiManagementOpening";
import { type SetStateAction, type Dispatch, useState } from "react";
import { ErpOperatingReconciliation } from "./ErpOperatingReconciliation";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { FxHistoryDialog } from "@/components/netposition/FxHistoryDialog";
import { useNetProfitDetailsState } from "./useNetProfitDetailsState";
import { NetProfitDetailsPageHeaderSection, NetProfitDetailsSection } from "./NetProfitDetailsPageHeaderSection";
import { NetProfitFormulaCard } from "./NetProfitFormulaCard";
import { ErpCustomNetPositionView } from "./ErpCustomNetPositionView";
import { useRefreshSalesProfitReports } from "./useErpNetPositionSalesProfitReports";
import { useNetProfitReportAccess } from "./useNetProfitReportAccess";

import { buildPositionSummary, isLubumbashiErp } from "./netPositionReportModel";
import { NetPositionAccounts } from "./NetPositionAccounts";
import { CurrencyContext, PartnerResults, ProfitComparison } from "./NetPositionReportSections";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netprofitdetailsCatalog } from "@/i18n/catalog/netprofitdetails";

function ReportHeader({
  state,
  refreshReport,
}: {
  state: ReturnType<typeof useNetProfitDetailsState>;
  refreshReport: ReturnType<typeof useNetProfitDetailsState>["refetch"];
}) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  const {
    data,
    clearDates,
    downloadExcel,
    error,
    fromDate,
    isFiltered,
    isPending,
    isFetching,
    period,
    setPeriod,
    toDate,
  } = state;
  const reportError = error && (
    <ErrorState
      title={t("netprofitdetails.couldNotLoadNet")}
      description={data ? t("netprofitdetails.showingTheLastLoaded") : error.message}
      actionLabel={t("netprofitdetails.retry")}
      onAction={() => void refreshReport()}
      actionPending={isFetching}
    />
  );
  const reportControls = (
    <>
      <NetProfitDetailsPageHeaderSection
        downloadExcel={downloadExcel}
        fromDate={fromDate}
        refetch={refreshReport}
        toDate={toDate}
      />

      <NetProfitDetailsSection clearDates={clearDates} isFiltered={isFiltered} period={period} setPeriod={setPeriod} />
    </>
  );
  return (
    <>
      {reportControls}
      {!data && isPending ? (
        <LoadingState title={t("netprofitdetails.loadingNetPositionDetails")} />
      ) : (
        reportError || (!data && <EmptyState title={t("netprofitdetails.noNetPositionDetails")} />)
      )}
    </>
  );
}
export default function NetProfitDetails() {
  const access = useNetProfitReportAccess();
  const { selectedCompany, isDeveloperMode, roleReady } = access;
  const state = useNetProfitDetailsState(
    selectedCompany?.id,
    isDeveloperMode || isLubumbashiErp(selectedCompany) || hasCompanyRule(selectedCompany, "kinshasa_profit_basis"),
    roleReady
  );

  const { data, formatAmount, fromDate, fxHistorySide, isFiltered, refetch, setFxHistorySide, toDate } = state;
  const refreshComparison = useRefreshSalesProfitReports(selectedCompany?.id);
  const refreshReport = () => {
    refreshComparison();
    return refetch();
  };

  const [showProfitComparison, setShowProfitComparison] = useState(false);
  const [bulkGroups, setBulkGroups] = useState<{ companyId: number | undefined; open: boolean }>();
  const expansion = bulkGroups?.companyId === selectedCompany?.id ? bulkGroups : undefined;

  const header = <ReportHeader state={state} refreshReport={refreshReport} />;
  if (!data) return <div className="space-y-5 w-full sm:p-4 md:p-6">{header}</div>;
  const { adjustedReport, forUsTotal, onUsTotal, isPositive, netPos, assetPct, showPositionComparison } =
    buildPositionSummary(data, selectedCompany, fromDate);
  return (
    <div className="space-y-5 w-full sm:p-4 md:p-6">
      {header}
      <LubumbashiManagementOpening
        company={selectedCompany}
        period={state.period}
        setPeriod={state.setPeriod}
        report={data}
        formatAmount={formatAmount}
      />
      {data && <FxHistoryButton setFxHistorySide={setFxHistorySide} />}

      <CurrencyContext data={data} />
      <NetProfitFormulaCard
        formatAmount={formatAmount}
        forUsTotal={forUsTotal}
        data={adjustedReport}
        onUsTotal={onUsTotal}
        isPositive={isPositive}
        netPos={netPos}
        assetPct={assetPct}
        showBalanceCalculation={showPositionComparison}
      />

      <ProfitComparison
        access={access}
        data={adjustedReport}
        fromDate={fromDate}
        toDate={toDate}
        showPositionComparison={showPositionComparison}
        showProfitComparison={showProfitComparison}
        setShowProfitComparison={setShowProfitComparison}
      />
      {isDeveloperMode && data && <ErpOperatingReconciliation data={data} formatAmount={formatAmount} />}

      <NetPositionAccounts
        access={access}
        state={state}
        data={adjustedReport}
        expansion={expansion}
        setBulkGroups={setBulkGroups}
      />
      {selectedCompany?.id != null && (
        <ErpCustomNetPositionView
          key={selectedCompany.id}
          companyId={selectedCompany.id}
          data={adjustedReport}
          formatAmount={formatAmount}
        />
      )}

      {fxHistorySide && data && (
        <FxHistoryDialog
          open={true}
          onOpenChange={(open) => {
            if (!open) setFxHistorySide(null);
          }}
          gain={isFiltered ? undefined : data.forUs.accounts.find((a) => a.code === "FX_UNREALIZED_GAIN")}
          loss={isFiltered ? undefined : data.onUs.accounts.find((a) => a.code === "FX_UNREALIZED_LOSS")}
          historical={isFiltered}
          asOf={toDate || undefined}
          scope="erp"
          companyId={selectedCompany?.id}
        />
      )}

      <PartnerResults
        data={data}
        formatAmount={formatAmount}
        showPartnerEquity={selectedCompany?.companyType === "supplier_partner"}
      />
    </div>
  );
}

function FxHistoryButton({ setFxHistorySide }: { setFxHistorySide: Dispatch<SetStateAction<"gain" | "loss" | null>> }) {
  const { t } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <div className="flex justify-end">
      <Button size="sm" variant="outline" onClick={() => setFxHistorySide("gain")}>
        {t("netprofitdetails.fxGainLoss")}
      </Button>
    </div>
  );
}
