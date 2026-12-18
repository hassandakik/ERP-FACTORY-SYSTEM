import type { Account } from "../types";
import type { JSX } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Wallet, Package, FileText, Landmark } from "lucide-react";

import { calculateNetAccountTotal, formatSignedSmartCurrency } from "../accountMath";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { EmptyState } from "@/components/ui/page-state";

export function BalanceSectionsPanel({ analytics }: { analytics: AnalyticsLegacyState }) {
  const {
    accountsLoading,
    activeSection,
    assetAccounts,
    cashAccounts,
    liabilityAccounts,
    loansBanksAccounts,
    renderHierarchicalAccounts,
  } = analytics;
  const assetTotal = calculateNetAccountTotal(assetAccounts);
  const liabilityTotal = calculateNetAccountTotal(liabilityAccounts);
  const cashTotal = calculateNetAccountTotal(cashAccounts);
  const loansBanksTotal = calculateNetAccountTotal(loansBanksAccounts);
  const renderCardContent = () => activeSection === "liabilities" && (
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between -mx-6 px-6 pb-4 mb-4 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-destructive/10 text-destructive">
                  <FileText className="h-4 w-4" />
                </div>
                <h4 className="font-semibold text-base">Liability Accounts</h4>
              </div>
              <div className="text-end">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Total</p>
                <p
                  className={`text-2xl font-bold font-mono tabular-nums ${liabilityTotal < 0 ? "text-destructive-soft-foreground" : ""}`}
                >
                  {formatSignedSmartCurrency(liabilityTotal)}
                </p>
              </div>
            </div>
            {accountsLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-14 w-full" />
                ))}
              </div>
            ) : liabilityAccounts.length === 0 ? (
              <EmptyState title="No liability accounts found" />
            ) : (
              <div className="table-responsive">
                <Table mobileLayout="cards">
                  <TableHeader className="sticky top-0 z-30 bg-background">
                    <TableRow>
                      <TableHead>Account Name</TableHead>
                      <TableHead className="text-end">Balance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>{renderHierarchicalAccounts(liabilityAccounts)}</TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="font-semibold">Total</TableCell>
                      <TableCell
                        className={`text-end font-bold font-mono ${liabilityTotal < 0 ? "text-destructive-soft-foreground" : ""}`}
                      >
                        {formatSignedSmartCurrency(liabilityTotal)}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      );
  const renderTableHeader = () => accountsLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-14 w-full" />
                ))}
              </div>
            ) : cashAccounts.length === 0 ? (
              <EmptyState title="No cash accounts found" />
            ) : (
              <div className="table-responsive">
                <Table mobileLayout="cards">
                  <TableHeader className="sticky top-0 z-30 bg-background">
                    <TableRow>
                      <TableHead>Account Name</TableHead>
                      <TableHead className="text-end">Balance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>{renderHierarchicalAccounts(cashAccounts)}</TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="font-semibold">Total Cash</TableCell>
                      <TableCell
                        className={`text-end font-bold font-mono ${cashTotal < 0 ? "text-destructive-soft-foreground" : ""}`}
                      >
                        {formatSignedSmartCurrency(cashTotal)}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            );
  return (
    <>
      {activeSection === "assets" && (
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between -mx-6 px-6 pb-4 mb-4 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <Package className="h-4 w-4" />
                </div>
                <h4 className="font-semibold text-base">Asset Accounts</h4>
              </div>
              <div className="text-end">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Total</p>
                <p
                  className={`text-2xl font-bold font-mono tabular-nums ${assetTotal < 0 ? "text-destructive-soft-foreground" : ""}`}
                >
                  {formatSignedSmartCurrency(assetTotal)}
                </p>
              </div>
            </div>
            {accountsLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-14 w-full" />
                ))}
              </div>
            ) : (
              renderAssets(assetAccounts, renderHierarchicalAccounts, assetTotal)
            )}
          </CardContent>
        </Card>
      )}
      {renderCardContent()}
      {activeSection === "cash" && (
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between -mx-6 px-6 pb-4 mb-4 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-success-soft text-success-soft-foreground">
                  <Wallet className="h-4 w-4" />
                </div>
                <h4 className="font-semibold text-base">Cash Accounts</h4>
              </div>
              <div className="text-end">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Total Cash</p>
                <p
                  className={`text-2xl font-bold font-mono tabular-nums ${cashTotal < 0 ? "text-destructive-soft-foreground" : ""}`}
                >
                  {formatSignedSmartCurrency(cashTotal)}
                </p>
              </div>
            </div>
            {renderTableHeader()}
          </CardContent>
        </Card>
      )}

      {activeSection === "loans-banks" && (
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between -mx-6 px-6 pb-4 mb-4 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                  <Landmark className="h-4 w-4" />
                </div>
                <h4 className="font-semibold text-base">Loans &amp; Bank Accounts</h4>
              </div>
              <div className="text-end">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Total Balance</p>
                <p
                  className={`text-2xl font-bold font-mono tabular-nums ${loansBanksTotal < 0 ? "text-destructive-soft-foreground" : ""}`}
                >
                  {formatSignedSmartCurrency(loansBanksTotal)}
                </p>
              </div>
            </div>
            {accountsLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-14 w-full" />
                ))}
              </div>
            ) : loansBanksAccounts.length === 0 ? (
              <EmptyState title="No loan or bank accounts found" />
            ) : (
              <div className="table-responsive">
                <Table mobileLayout="cards">
                  <TableHeader className="sticky top-0 z-30 bg-background">
                    <TableRow>
                      <TableHead>Account Name</TableHead>
                      <TableHead className="text-end">Balance</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>{renderHierarchicalAccounts(loansBanksAccounts)}</TableBody>
                  <TableFooter>
                    <TableRow>
                      <TableCell className="font-semibold">Total Balance</TableCell>
                      <TableCell
                        className={`text-end font-bold font-mono ${loansBanksTotal < 0 ? "text-destructive-soft-foreground" : ""}`}
                      >
                        {formatSignedSmartCurrency(loansBanksTotal)}
                      </TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}

function renderAssets(
  assetAccounts: Account[],
  renderHierarchicalAccounts: (accountList: Account[]) => JSX.Element,
  assetTotal: number
) {
  return assetAccounts.length === 0 ? (
    <EmptyState title="No asset accounts found" />
  ) : (
    <div className="table-responsive">
      <Table mobileLayout="cards">
        <TableHeader className="sticky top-0 z-30 bg-background">
          <TableRow>
            <TableHead>Account Name</TableHead>
            <TableHead className="text-end">Balance</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>{renderHierarchicalAccounts(assetAccounts)}</TableBody>
        <TableFooter>
          <TableRow>
            <TableCell className="font-semibold">Total</TableCell>
            <TableCell
              className={`text-end font-bold font-mono ${assetTotal < 0 ? "text-destructive-soft-foreground" : ""}`}
            >
              {formatSignedSmartCurrency(assetTotal)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}
