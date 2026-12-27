import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { DataTable } from "@/components/ui/data-table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CodeLabel } from "@/components/CodeLabel";
import { type Consolidation } from "./GroupConsolidationAccountingTypes";
import {
  GroupConsolidationAccountingCardSection,
  useGroupConsolidationAccountingState,
} from "./useGroupConsolidationAccountingState";
import { GroupConsolidationMemberTrialBalanceCard } from "./GroupConsolidationMemberTrialBalanceCard";
import { GroupConsolidationAccountingHeader } from "./GroupConsolidationAccountingHeader";
import { GroupConsolidationScopeCard } from "./GroupConsolidationScopeCard";
import { ConsolidatedLedgerCard } from "./ConsolidatedLedgerCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { groupConsolidationCatalog } from "@/i18n/catalog/group-consolidation";

import { type QueryObserverSuccessResult, type QueryObserverPlaceholderResult } from "@tanstack/react-query";

/** Company selection and period of the report; a change starts the trial balance with no column rules. */
function trialScope(chosen: number[], from: string, asOf: string) {
  return [...chosen].sort((a, b) => a - b).join(",") + "|" + from + "|" + asOf;
}

export default function GroupConsolidationAccounting() {
  const { t: mt, tNode: mtNode } = useModuleTranslation(groupConsolidationCatalog);
  const {
    asOf,
    available,
    chosen,
    companies,
    companyName,
    filter,
    financialRows,
    from,
    includeZero,
    onlyIssues,
    ready,
    report,
    setAsOf,
    setChosen,
    setFilter,
    setFrom,
    setIncludeZero,
    setOnlyIssues,
    setTab,
    tab,
    transfers,
  } = useGroupConsolidationAccountingState();
  // A voucher belongs to its own company. Opening its ID inside the user's
  // selected company would show the wrong ledger or leak an unrelated voucher.
  // Display reference and owner company; switch to that company to drill in.
  return (
    <Tabs
      value={tab}
      onValueChange={(value) => setTab(value as typeof tab)}
      className="space-y-5 p-3 sm:p-5"
      data-testid="group-accounting-consolidation"
    >
      <GroupConsolidationAccountingHeader
        report={report}
        tab={tab}
        from={from}
        asOf={asOf}
        onlyIssues={onlyIssues}
        financialRows={financialRows}
        transfers={transfers}
        companyName={companyName}
      />
      <GroupConsolidationScopeCard
        companies={companies}
        setChosen={setChosen}
        available={available}
        chosen={chosen}
        from={from}
        setFrom={setFrom}
        asOf={asOf}
        setAsOf={setAsOf}
        ready={ready}
        report={report}
        tab={tab}
        transfers={transfers}
      />
      {report.isError && (
        <ErrorState
          title={mt("group-consolidation.couldNotLoadConsolidation")}
          description={report.error.message}
          actionLabel={mt("group-consolidation.retry")}
          onAction={() => void report.refetch()}
        />
      )}
      {report.isLoading && <LoadingState title={mt("group-consolidation.readingMemberCompanyAccounting")} />}
      {companies.isSuccess && available.length > 0 && !chosen.length && (
        <EmptyState title={mt("group-consolidation.selectCompaniesToView")} />
      )}
      {!report.isError && ready && report.data && (
        <>
          <ConsolidatedLedgerCard report={{ data: report.data }} />
          <TabsList aria-label={mt("group-consolidation.consolidationViews")}>
            {(["pairs", "trial", "transfers", "workpaper"] as const).map((t) => (
              <TabsTrigger key={t} value={t}>
                {t === "pairs"
                  ? mt("group-consolidation.intercompanyPairs")
                  : t === "trial"
                    ? mt("group-consolidation.trialBalance")
                    : t === "transfers"
                      ? mt("group-consolidation.transferIntegrity")
                      : mt("group-consolidation.eliminationWorkpaper")}
              </TabsTrigger>
            ))}
          </TabsList>
          {tab === "pairs" && (
            <TabsContent value="pairs">
              <Card>
                <CardHeader>
                  <CardTitle>{mt("group-consolidation.pairedIntercompanyBalances")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm text-muted-foreground">{mt("group-consolidation.twoWayUnmatchedAmounts")}</p>
                  <DataTable
                    maxHeight="var(--workspace-table-max-height)"
                    emptyMessage=""
                    rows={report.data.pairs.filter((p) => !onlyIssues || p.status !== "matched" || p.reason)}
                    rowKey={(p) => p.exactPairKey ?? p.companyIds.join(":")}
                    rowProps={() => ({ className: "align-top" })}
                    columns={[
                      {
                        id: "companies",
                        header: mt("group-consolidation.companies"),
                        phone: "title",
                        cell: (p) => (
                          <>
                            {p.companyNames.join(" ↔ ")}
                            {p.exactPairKind && (
                              <div className="text-xs text-muted-foreground">
                                {p.exactPairKind.replaceAll("-", " ")}
                              </div>
                            )}
                          </>
                        ),
                      },
                      {
                        id: "receivable",
                        header: mt("group-consolidation.receivableUsd"),
                        numeric: true,
                        cell: (p) => p.receivables,
                      },
                      {
                        id: "payable",
                        header: mt("group-consolidation.payableUsd"),
                        numeric: true,
                        cell: (p) => p.payables,
                      },
                      {
                        id: "matched",
                        header: mt("group-consolidation.matchedUsd"),
                        numeric: true,
                        cell: (p) => (
                          <>
                            {p.matchedUsd}
                            <div className="text-xs text-muted-foreground">
                              {mtNode("group-consolidation.applied", { appliedUsd: p.appliedUsd })}
                            </div>
                          </>
                        ),
                      },
                      {
                        id: "residual",
                        header: mt("group-consolidation.residualUsd"),
                        numeric: true,
                        cell: (p) => p.differenceUsd,
                      },
                      {
                        id: "review",
                        header: mt("group-consolidation.review"),
                        cell: (p) => (
                          <>
                            <CodeLabel code={p.status} />
                            {p.reason && <p className="text-destructive text-xs">{p.reason}</p>}
                          </>
                        ),
                      },
                    ]}
                  />
                  {report.data.pairs.filter((pair) => !onlyIssues || pair.status !== "matched" || pair.reason)
                    .length === 0 && <EmptyState title={mt("group-consolidation.noMatchingIntercompanyBalances")} />}
                  <label className="text-sm flex gap-2 items-center">
                    <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
                    {mt("group-consolidation.showMismatchesOrBlocked")}
                  </label>
                </CardContent>
              </Card>
            </TabsContent>
          )}
          {tab === "trial" && (
            <TabsContent value="trial">
              <GroupConsolidationMemberTrialBalanceCard
                {...{ filter, financialRows, includeZero, setFilter, setIncludeZero }}
                scope={trialScope(chosen, from, asOf)}
              />
            </TabsContent>
          )}
          {tab === "transfers" && (
            <TabsContent value="transfers">
              <GroupConsolidationAccountingCardSection
                companyName={companyName}
                onlyIssues={onlyIssues}
                setOnlyIssues={setOnlyIssues}
                transfers={transfers}
              />
            </TabsContent>
          )}
          {tab === "workpaper" && (
            <TabsContent value="workpaper">
              <Card>
                <CardHeader>
                  <CardTitle>{mt("group-consolidation.balancedPresentationOnlyElimin")}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm text-muted-foreground">{mt("group-consolidation.theseDebitsAndCredits")}</p>
                  <DebitInternalPayableTable report={report} companyName={companyName} />
                  {!report.data.eliminations.length && (
                    <p className="text-sm text-muted-foreground">{mt("group-consolidation.noSourceVerifiedTwo")}</p>
                  )}
                  <p className="text-sm font-semibold">{mt("group-consolidation.sourcePostingsChangedZero")}</p>
                </CardContent>
              </Card>
            </TabsContent>
          )}
          <Card>
            <CardHeader>
              <CardTitle>{mt("group-consolidation.consolidationAccountingLimits")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              {Object.values(report.data.policy).map((v, i) => (
                <p key={i}>{v}</p>
              ))}
            </CardContent>
          </Card>
        </>
      )}
    </Tabs>
  );
}

function DebitInternalPayableTable({
  report,
  companyName,
}: {
  report: QueryObserverSuccessResult<Consolidation, Error> | QueryObserverPlaceholderResult<Consolidation, Error>;
  companyName: (id: number) => string;
}) {
  const { t: mt } = useModuleTranslation(groupConsolidationCatalog);
  return (
    <DataTable
      maxHeight="var(--workspace-table-max-height)"
      emptyMessage=""
      rows={report.data.eliminations}
      rowKey={(_item, i) => i}
      columns={[
        {
          id: "debit",
          header: mt("group-consolidation.debitInternalPayable"),
          cell: (item) => (
            <>
              {companyName(item.debitCompanyId)} ·{" "}
              {item.debitAccountKind === "supplier"
                ? mt("group-consolidation.supplier")
                : mt("group-consolidation.ledger")}{" "}
              #{item.debitAccountId}
            </>
          ),
        },
        {
          id: "credit",
          header: mt("group-consolidation.creditInternalReceivable"),
          cell: (item) => (
            <>
              {companyName(item.creditCompanyId)} ·{" "}
              {item.creditAccountKind === "supplier"
                ? mt("group-consolidation.supplier")
                : mt("group-consolidation.ledger")}{" "}
              #{item.creditAccountId}
            </>
          ),
        },
        {
          id: "usd",
          header: mt("group-consolidation.usdEachSide"),
          numeric: true,
          cell: (item) => item.amountUsd,
        },
      ]}
    />
  );
}
