import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { label } from "./GroupConsolidationAccountingTypes";
import {
  GroupConsolidationAccountingCardSection,
  useGroupConsolidationAccountingState,
} from "./useGroupConsolidationAccountingState";
import { GroupConsolidationMemberTrialBalanceCard } from "./GroupConsolidationMemberTrialBalanceCard";
import { GroupConsolidationAccountingHeader } from "./GroupConsolidationAccountingHeader";
import { GroupConsolidationScopeCard } from "./GroupConsolidationScopeCard";

export default function GroupConsolidationAccounting() {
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
          title="Could not load consolidation report"
          description={report.error.message}
          actionLabel="Retry"
          onAction={() => void report.refetch()}
        />
      )}
      {report.isLoading && <LoadingState title="Reading member company accounting" />}
      {companies.isSuccess && available.length > 0 && !chosen.length && (
        <EmptyState title="Select companies to view the report" />
      )}
      {!report.isError && ready && report.data && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Consolidated ledger — provisional USD</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {(
                  [
                    ["Total assets", report.data.totals.assetsUsd],
                    ["Total liabilities", report.data.totals.liabilitiesUsd],
                    ["Total equity", report.data.totals.equityUsd],
                    ["Period income", report.data.totals.periodIncomeUsd],
                    ["Period cost of sales", report.data.totals.periodCostOfSalesUsd],
                    ["Period operating expenses", report.data.totals.periodOperatingExpensesUsd],
                    [
                      "Period result (pre internal-sale elimination)",
                      report.data.totals.periodResultBeforeInternalSalesEliminationUsd,
                    ],
                    ["Unmatched intercompany balances", report.data.totals.unmatchedIntercompanyUsd],
                  ] as Array<[string, string]>
                ).map(([title, value]) => (
                  <div key={title}>
                    <p className="text-xs text-muted-foreground">{title}</p>
                    <p className="font-semibold text-lg tabular-nums">{value}</p>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                <div>
                  <span className="text-muted-foreground">Original debits</span>
                  <p className="font-medium tabular-nums">{report.data.totals.grossDebitUsd}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Original credits</span>
                  <p className="font-medium tabular-nums">{report.data.totals.grossCreditUsd}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Presentation-only elimination</span>
                  <p className="font-medium tabular-nums">{report.data.totals.eliminationDebitUsd} per side</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Adjusted debits</span>
                  <p className="font-medium tabular-nums">{report.data.totals.adjustedDebitUsd}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Adjusted credits</span>
                  <p className="font-medium tabular-nums">{report.data.totals.adjustedCreditUsd}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Unbalanced difference</span>
                  <p className="font-medium tabular-nums">{report.data.totals.adjustedUnbalancedUsd}</p>
                </div>
              </div>
              <p className="text-sm font-semibold">This is not a certified consolidated financial statement.</p>
              {report.data.certification.blockers.map((w, i) => (
                <p className="text-xs text-muted-foreground" key={i}>
                  • {w}
                </p>
              ))}
            </CardContent>
          </Card>
          <TabsList aria-label="Consolidation views">
            {(["pairs", "trial", "transfers", "workpaper"] as const).map((t) => (
              <TabsTrigger key={t} value={t}>
                {t === "pairs"
                  ? "Intercompany pairs"
                  : t === "trial"
                    ? "Trial balance"
                    : t === "transfers"
                      ? "Transfer integrity"
                      : "Elimination workpaper"}
              </TabsTrigger>
            ))}
          </TabsList>
          {tab === "pairs" && (
            <TabsContent value="pairs">
              <Card>
                <CardHeader>
                  <CardTitle>Paired intercompany balances</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Two-way unmatched amounts stay visible. Shared accounts involving several counterparties are not
                    arbitrarily allocated to one company.
                  </p>
                  <div className="max-h-[630px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
                    <Table mobileLayout="cards" className="w-full text-sm">
                      <TableHeader>
                        <TableRow className="border-b text-left">
                          <TableHead className="p-2">Companies</TableHead>
                          <TableHead className="p-2 text-right">Receivable USD</TableHead>
                          <TableHead className="p-2 text-right">Payable USD</TableHead>
                          <TableHead className="p-2 text-right">Matched USD</TableHead>
                          <TableHead className="p-2 text-right">Residual USD</TableHead>
                          <TableHead className="p-2">Review</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {report.data.pairs
                          .filter((p) => !onlyIssues || p.status !== "matched" || p.reason)
                          .map((p) => (
                            <TableRow key={p.exactPairKey ?? p.companyIds.join(":")} className="border-b align-top">
                              <TableCell className="p-2">
                                {p.companyNames.join(" ↔ ")}
                                {p.exactPairKind && (
                                  <div className="text-xs text-muted-foreground">
                                    {p.exactPairKind.replaceAll("-", " ")}
                                  </div>
                                )}
                              </TableCell>
                              <TableCell className="p-2 text-right tabular-nums">{p.receivables}</TableCell>
                              <TableCell className="p-2 text-right tabular-nums">{p.payables}</TableCell>
                              <TableCell className="p-2 text-right tabular-nums">
                                {p.matchedUsd}
                                <div className="text-xs text-muted-foreground">Applied: {p.appliedUsd}</div>
                              </TableCell>
                              <TableCell className="p-2 text-right tabular-nums">{p.differenceUsd}</TableCell>
                              <TableCell className="p-2">
                                {label(p.status)}
                                {p.reason && <p className="text-destructive text-xs">{p.reason}</p>}
                              </TableCell>
                            </TableRow>
                          ))}
                      </TableBody>
                    </Table>
                  </div>
                  {report.data.pairs.filter((pair) => !onlyIssues || pair.status !== "matched" || pair.reason)
                    .length === 0 && <EmptyState title="No matching intercompany balances" />}
                  <label className="text-sm flex gap-2 items-center">
                    <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
                    Show mismatches or blocked pairs only
                  </label>
                </CardContent>
              </Card>
            </TabsContent>
          )}
          {tab === "trial" && (
            <TabsContent value="trial">
              <GroupConsolidationMemberTrialBalanceCard
                filter={filter}
                financialRows={financialRows}
                includeZero={includeZero}
                setFilter={setFilter}
                setIncludeZero={setIncludeZero}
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
                  <CardTitle>Balanced presentation-only eliminations</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm text-muted-foreground">
                    These debits and credits exist only in this consolidated report. They are not accounting vouchers,
                    cannot be posted from this page and do not alter the selected companies.
                  </p>
                  <div className="max-h-[540px] overflow-auto max-sm:max-h-none max-sm:overflow-visible">
                    <Table mobileLayout="cards" className="w-full text-sm">
                      <TableHeader>
                        <TableRow className="border-b text-left">
                          <TableHead className="p-2">Debit — internal payable</TableHead>
                          <TableHead className="p-2">Credit — internal receivable</TableHead>
                          <TableHead className="p-2 text-right">USD each side</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {report.data.eliminations.map((item, i) => (
                          <TableRow className="border-b" key={i}>
                            <TableCell className="p-2">
                              {companyName(item.debitCompanyId)} ·{" "}
                              {item.debitAccountKind === "supplier" ? "Supplier" : "Ledger"} #{item.debitAccountId}
                            </TableCell>
                            <TableCell className="p-2">
                              {companyName(item.creditCompanyId)} ·{" "}
                              {item.creditAccountKind === "supplier" ? "Supplier" : "Ledger"} #{item.creditAccountId}
                            </TableCell>
                            <TableCell className="p-2 text-right tabular-nums">{item.amountUsd}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  {!report.data.eliminations.length && (
                    <p className="text-sm text-muted-foreground">
                      No source-verified two-company matching adjustments could be produced for this selection.
                    </p>
                  )}
                  <p className="text-sm font-semibold">Source postings changed: zero.</p>
                </CardContent>
              </Card>
            </TabsContent>
          )}
          <Card>
            <CardHeader>
              <CardTitle>Consolidation accounting limits</CardTitle>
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
