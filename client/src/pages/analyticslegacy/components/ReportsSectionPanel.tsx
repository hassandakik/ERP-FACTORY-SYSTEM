import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DollarSign, ChevronRight, ChevronDown, BarChart3 } from "lucide-react";

import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { NetProfitPurchaseAccountsRow } from "./NetProfitPurchaseAccountsRow";
import { NetProfitRightPane } from "./NetProfitRightPane";
import { activationProps } from "@/lib/keyboardActivation";

export function ReportsSectionPanel({ analytics }: { analytics: AnalyticsLegacyState }) {
  const {
    activeSection,
    appMode,
    expandedNetProfitSections,
    formatAmount,
    loadingNetProfit,
    navigate,
    netProfitData,
    plEndDate,
    plStartDate,
    setActiveSection,
    toggleNetProfitSection,
  } = analytics;
  return (
    <>
      {activeSection === "reports" && (
        <div className="space-y-4">
          {/* Net Profit Report - Tally Prime style */}
          <Card className="p-6">
            <div className="mb-4">
              <h3 className="text-lg font-medium flex items-center gap-2">
                <DollarSign className="h-5 w-5" />
                Net Profit (P&L Statement)
              </h3>
            </div>

            {loadingNetProfit ? (
              <div className="space-y-3">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : netProfitData ? (
              <div className="space-y-6">
                {/* Opening Balances — shown only for All Time view (no date filter) */}
                {!plStartDate &&
                  !plEndDate &&
                  netProfitData.openingBalancesNet != null &&
                  netProfitData.openingBalancesNet !== 0 && (
                    <div
                      className="flex items-center justify-between px-4 py-3 rounded-lg border bg-muted/30"
                      data-testid="row-opening-balances"
                    >
                      <span className="flex items-center gap-2 font-medium text-sm">
                        <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
                        Opening Balances (Balance B/F)
                      </span>
                      <span className="font-mono text-sm">{formatAmount(netProfitData.openingBalancesNet)}</span>
                    </div>
                  )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Left Pane */}
                  <div className="border rounded-lg overflow-hidden">
                    <div className="bg-muted/50 p-3 border-b">
                      <span className="font-semibold">Particulars</span>
                    </div>
                    <div className="divide-y">
                      {/* Opening Stock */}
                      <div
                        className={`flex justify-between items-center p-3 ${appMode !== "factory" ? "cursor-pointer hover-elevate" : ""}`}
                        {...activationProps(() => appMode !== "factory" && navigate("/opening-stock"))}
                        data-testid="row-opening-stock"
                      >
                        <span className="flex items-center gap-2">
                          <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
                          Opening Stock
                        </span>
                        <span className="font-mono">{formatAmount(netProfitData.leftPane.openingStock.value)}</span>
                      </div>

                      {/* Purchase Accounts */}
                      <NetProfitPurchaseAccountsRow
                        toggleNetProfitSection={toggleNetProfitSection}
                        expandedNetProfitSections={expandedNetProfitSections}
                        netProfitData={netProfitData}
                        formatAmount={formatAmount}
                      />

                      {/* Direct Incomes - Moved to Right Pane (Credit side) */}
                      {(netProfitData.rightPane?.directIncomes?.accounts?.filter(
                        (a) => Number(a.debit) !== 0 || Number(a.credit) !== 0
                      ).length ?? 0) > 0 && (
                        <div>
                          <div
                            className="flex justify-between items-center p-3 cursor-pointer hover-elevate"
                            {...activationProps(() => toggleNetProfitSection("directIncomes"))}
                            data-testid="row-direct-incomes"
                          >
                            <span className="flex items-center gap-2">
                              {expandedNetProfitSections.has("directIncomes") ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
                              )}
                              Direct Incomes
                              <span className="text-xs text-muted-foreground">
                                (
                                {
                                  netProfitData.rightPane!.directIncomes.accounts.filter(
                                    (a) => Number(a.debit) !== 0 || Number(a.credit) !== 0
                                  ).length
                                }
                                )
                              </span>
                            </span>
                            <span className="font-mono">
                              {formatAmount(netProfitData.rightPane!.directIncomes.total)}
                            </span>
                          </div>
                          {expandedNetProfitSections.has("directIncomes") && (
                            <div className="bg-muted/30 divide-y">
                              {netProfitData
                                .rightPane!.directIncomes.accounts.filter(
                                  (a) => Number(a.debit) !== 0 || Number(a.credit) !== 0
                                )
                                .map((acc) => (
                                  <div
                                    key={acc.id}
                                    className="flex justify-between items-center px-6 py-2 text-sm text-muted-foreground"
                                  >
                                    <span>{acc.name}</span>
                                    <span className="font-mono">
                                      Dr: {formatAmount(acc.debit)} | Cr: {formatAmount(acc.credit)}
                                    </span>
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Direct Expenses */}
                      {netProfitData.leftPane.directExpenses.accounts.filter(
                        (a) => Number(a.debit) !== 0 || Number(a.credit) !== 0
                      ).length > 0 && (
                        <div>
                          <div
                            className="flex justify-between items-center p-3 cursor-pointer hover-elevate"
                            {...activationProps(() => toggleNetProfitSection("directExpenses"))}
                            data-testid="row-direct-expenses"
                          >
                            <span className="flex items-center gap-2">
                              {expandedNetProfitSections.has("directExpenses") ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
                              )}
                              Direct Expenses
                              <span className="text-xs text-muted-foreground">
                                (
                                {
                                  netProfitData.leftPane.directExpenses.accounts.filter(
                                    (a) => Number(a.debit) !== 0 || Number(a.credit) !== 0
                                  ).length
                                }
                                )
                              </span>
                            </span>
                            <span className="font-mono">
                              {formatAmount(netProfitData.leftPane.directExpenses.total)}
                            </span>
                          </div>
                          {expandedNetProfitSections.has("directExpenses") && (
                            <div className="bg-muted/30 divide-y">
                              {netProfitData.leftPane.directExpenses.accounts
                                .filter((a) => Number(a.debit) !== 0 || Number(a.credit) !== 0)
                                .map((acc) => (
                                  <div
                                    key={acc.id}
                                    className="flex justify-between items-center px-6 py-2 text-sm text-muted-foreground"
                                  >
                                    <span>{acc.name}</span>
                                    <span className="font-mono">
                                      Dr: {formatAmount(acc.debit)} | Cr: {formatAmount(acc.credit)}
                                    </span>
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Total */}
                      <div className="flex justify-between items-center p-3 bg-primary/10 font-semibold border-t-2">
                        <span>Total</span>
                        <span className="font-mono">{formatAmount(netProfitData.leftPane.tradingTotal)}</span>
                      </div>

                      {/* Separator */}
                      <div className="h-4 bg-muted/30"></div>

                      {/* Indirect Expenses */}
                      <div>
                        {(() => {
                          const nonZeroIndirectExp = netProfitData.leftPane.indirectExpenses.accounts.filter(
                            (a) => Number(a.debit) !== 0 || Number(a.credit) !== 0
                          );
                          return (
                            <>
                              <div
                                className="flex justify-between items-center p-3 cursor-pointer hover-elevate"
                                {...activationProps(() => toggleNetProfitSection("indirectExpenses"))}
                                data-testid="row-indirect-expenses"
                              >
                                <span className="flex items-center gap-2">
                                  {expandedNetProfitSections.has("indirectExpenses") ? (
                                    <ChevronDown className="h-4 w-4" />
                                  ) : (
                                    <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
                                  )}
                                  Indirect Expenses
                                  {nonZeroIndirectExp.length > 0 && (
                                    <span className="text-xs text-muted-foreground">({nonZeroIndirectExp.length})</span>
                                  )}
                                </span>
                                <span className="font-mono">
                                  {formatAmount(netProfitData.leftPane.indirectExpenses.total)}
                                </span>
                              </div>
                              {expandedNetProfitSections.has("indirectExpenses") && nonZeroIndirectExp.length > 0 && (
                                <div className="bg-muted/30 divide-y">
                                  {nonZeroIndirectExp.map((acc) => (
                                    <div
                                      key={acc.id}
                                      className="flex justify-between items-center px-6 py-2 text-sm text-muted-foreground"
                                    >
                                      <span>{acc.name}</span>
                                      <span className="font-mono">
                                        Dr: {formatAmount(acc.debit)} | Cr: {formatAmount(acc.credit)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                  {/* Right Pane */}
                  <NetProfitRightPane
                    setActiveSection={setActiveSection}
                    formatAmount={formatAmount}
                    netProfitData={netProfitData}
                    appMode={appMode}
                    navigate={navigate}
                    toggleNetProfitSection={toggleNetProfitSection}
                    expandedNetProfitSections={expandedNetProfitSections}
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 py-14 text-muted-foreground">
                <BarChart3 className="h-10 w-10 opacity-25" />
                <p className="text-sm font-medium">No data available</p>
                <p className="text-xs opacity-60">Adjust your filters and try again</p>
              </div>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
