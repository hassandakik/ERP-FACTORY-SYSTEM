/** The cards of the historical accounting page, one per question it answers. */
import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { prettify } from "./HistoricalAccountingHeader";
import { HistoricalTrialBalanceTable } from "./useHistoricalAccountingState";
import type { HistoricalState, SelectedReport } from "./useHistoricalAccountingState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { historicalCatalog } from "@/i18n/catalog/historical";

export function HistoricalPeriodCard({
  asOf,
  from,
  report,
  section,
  setAsOf,
  setFrom,
  stock,
}: Pick<HistoricalState, "asOf" | "from" | "report" | "section" | "setAsOf" | "setFrom" | "stock">) {
  const { t } = useModuleTranslation(historicalCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("historical.asOfFinancialPeriod")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid sm:grid-cols-3 gap-3">
          <BrowseRangeNavigation
            from={from}
            to={asOf}
            onChange={(from, to) => {
              setFrom(from);
              setAsOf(to);
            }}
            scopeKey="historical-accounting"
            className="sm:col-span-2"
          >
            <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <Label htmlFor="history-from">{t("historical.periodFrom")}</Label>
                <Input id="history-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="history-asof">{t("historical.asOfBusinessDate")}</Label>
                <Input id="history-asof" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
              </div>
            </div>
          </BrowseRangeNavigation>
          <div className="flex items-end">
            <Button
              variant="outline"
              className="w-full"
              disabled={report.isFetching}
              onClick={() => {
                void report.refetch();
                if (section === "stock" && asOf) void stock.refetch();
              }}
            >
              {t("historical.refreshHistoricalEvidence")}
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t("historical.dateBlankMeansThe")}</p>
      </CardContent>
    </Card>
  );
}

export function RetrospectiveBalancesCard({ selected }: SelectedReport) {
  const { t, tNode } = useModuleTranslation(historicalCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("historical.retrospectiveAccountingBalance")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm">
          {tNode("historical.accountingBasisTrialBalance", {
            fromDate: selected.fromDate,
            asOfDate: selected.asOfDate,
            prettify: prettify(selected.basis),
            value: selected.balance.balanced
              ? t("historical.balancedUnderCurrentLedger")
              : t("historical.notBalancedNoPlug"),
          })}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {(
            [
              [t("historical.openingDebits"), selected.balance.totals.openingDebit],
              [t("historical.openingCredits"), selected.balance.totals.openingCredit],
              [t("historical.closingDebits"), selected.balance.totals.closingDebit],
              [t("historical.closingCredits"), selected.balance.totals.closingCredit],
              [t("historical.unexplainedDifference"), selected.balance.unexplainedDifferenceUsd],
              [t("historical.periodIncome"), selected.pnl.incomeUsd],
              [t("historical.periodCogs"), selected.pnl.costOfSalesUsd],
              [t("historical.periodOperatingExpenses"), selected.pnl.otherExpensesUsd],
              [t("historical.periodResultProvisional"), selected.pnl.profitBeforeOtherEliminationsUsd],
            ] as Array<[string, string]>
          ).map(([key, val]) => (
            <div key={key}>
              <p className="text-xs text-muted-foreground">{key}</p>
              <p className="text-lg font-semibold tabular-nums">{val}</p>
            </div>
          ))}
        </div>
        <p className="text-sm font-semibold">{t("historical.historicalCertificationUnavail")}</p>
        {selected.reliability.blockers.map((x, i) => (
          <p key={i} className="text-sm text-destructive">
            {x}
          </p>
        ))}
      </CardContent>
    </Card>
  );
}

export function AccountBalancesCard({
  accounts,
  asOf,
  from,
  includeZero,
  search,
  selected,
  setIncludeZero,
  setSearch,
}: Pick<HistoricalState, "accounts" | "asOf" | "from" | "includeZero" | "search" | "setIncludeZero" | "setSearch"> &
  SelectedReport) {
  const { t, tNode } = useModuleTranslation(historicalCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("historical.accountAndPartyBalances")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Input
            placeholder={t("historical.findAccountTypeOr")}
            className="max-w-xs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <label className="text-sm flex gap-2 items-center">
            <input type="checkbox" checked={includeZero} onChange={(e) => setIncludeZero(e.target.checked)} />{" "}
            {t("historical.includeZeroBalances")}
          </label>
        </div>
        <p className="text-xs text-muted-foreground">
          {tNode("historical.openingSideAssumptionS", { openingSidesAssumed: selected.balance.openingSidesAssumed })}
        </p>
        <HistoricalTrialBalanceTable accounts={accounts} scope={selected.companyId + "|" + from + "|" + asOf} />
      </CardContent>
    </Card>
  );
}
