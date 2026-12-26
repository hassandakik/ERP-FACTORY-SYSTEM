import { ErrorText } from "@/components/error-help/ErrorText";
import { Button } from "@/components/ui/button";
import { useHistoricalAccountingState } from "./useHistoricalAccountingState";
import { HistoricalAccountingHeader } from "./HistoricalAccountingHeader";
import { HistoricalReconciliationEvidenceCard } from "./HistoricalReconciliationEvidenceCard";
import { HistoricalPeriodCard, RetrospectiveBalancesCard, AccountBalancesCard } from "./HistoricalAccountingCards";
import { PostingChronologyCard, ReplayedStockCard, EvidenceLimitationsCard } from "./HistoricalEvidenceCards";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { historicalCatalog } from "@/i18n/catalog/historical";

export default function HistoricalAccounting() {
  const { t } = useModuleTranslation(historicalCatalog);
  const {
    accounts,
    asOf,
    from,
    includeZero,
    links,
    report,
    search,
    section,
    selected,
    setAsOf,
    setFrom,
    setIncludeZero,
    setSearch,
    setSection,
    setShowRetired,
    showRetired,
    stock,
    vouchers,
  } = useHistoricalAccountingState();
  return (
    <div className="space-y-5 p-3 sm:p-5" data-testid="historical-accounting">
      <HistoricalAccountingHeader
        selected={selected}
        section={section}
        from={from}
        asOf={asOf}
        accounts={accounts}
        vouchers={vouchers}
      />
      <HistoricalPeriodCard
        asOf={asOf}
        from={from}
        report={report}
        section={section}
        setAsOf={setAsOf}
        setFrom={setFrom}
        stock={stock}
      />
      {report.isError && (
        <ErrorText role="alert" className="text-destructive text-sm">
          {(report.error as Error).message}
        </ErrorText>
      )}
      {report.isLoading && (
        <p className="text-sm text-muted-foreground">{t("historical.loadingDatedLedgerEvidence")}</p>
      )}
      {selected && (
        <>
          <RetrospectiveBalancesCard selected={selected} />
          <div className="flex flex-wrap gap-2">
            {(["trial", "timeline", "matching", "stock", "limits"] as const).map((s) => (
              <Button key={s} size="sm" variant={section === s ? "default" : "outline"} onClick={() => setSection(s)}>
                {
                  (
                    {
                      trial: t("historical.trialBalance"),
                      timeline: t("historical.postingChronology"),
                      matching: t("historical.reconciliationEvidence"),
                      stock: t("historical.erpStockAtCost2"),
                      limits: t("historical.historicalDataLimitations"),
                    } as const
                  )[s]
                }
              </Button>
            ))}
          </div>
          {section === "trial" && (
            <AccountBalancesCard
              accounts={accounts}
              asOf={asOf}
              from={from}
              includeZero={includeZero}
              search={search}
              selected={selected}
              setIncludeZero={setIncludeZero}
              setSearch={setSearch}
            />
          )}
          {section === "timeline" && (
            <PostingChronologyCard
              selected={selected}
              setShowRetired={setShowRetired}
              showRetired={showRetired}
              vouchers={vouchers}
            />
          )}
          {section === "matching" && <HistoricalReconciliationEvidenceCard selected={selected} />}
          {section === "stock" && <ReplayedStockCard asOf={asOf} stock={stock} />}
          {section === "limits" && <EvidenceLimitationsCard links={links} selected={selected} />}
        </>
      )}
    </div>
  );
}
