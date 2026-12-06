import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { ErpListTable } from "@/erp-core";
import { FileText } from "lucide-react";
import { PeriodFilter } from "@/components/ui/period-filter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/page-state";
import { Badge } from "@/components/ui/badge";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import {
  ledgerVoucherFields,
  ledgerVoucherKinds,
  ledgerVoucherLabels,
  ledgerVoucherValues,
  prepareLedgerVoucherLines,
} from "./ledgerVoucherHeaders";
import { voucherTypeColors } from "./LedgerVouchersHelpers";
import { useLedgerVouchersState } from "./useLedgerVouchersState";

const headerColumns = defineLoadedTableColumns(
  ledgerVoucherFields,
  ledgerVoucherLabels,
  ledgerVoucherKinds,
  ledgerVoucherValues
);

export default function LedgerVouchers() {
  const {
    navigate,
    readScope,
    routePrefix,
    formatAmount,
    formatShortDate,
    accountId,
    year,
    month,
    periodFilter,
    setPeriodFilter,
    data,
    isLoading,
    isError,
    refetch,
    handleVoucherClick,
  } = useLedgerVouchersState();

  const isPhone = useErpPhoneLayout();
  const fullRows = useMemo(() => prepareLedgerVoucherLines(data), [data]);
  const menus = useLoadedTableColumnMenus(
    fullRows,
    headerColumns,
    JSON.stringify([readScope, routePrefix, accountId, year, month]),
    "ledger-vouchers-column"
  );
  const visibleRows = menus.filteredRows;

  if (!accountId || !year || !month) {
    return (
      <div className="p-6">
        <p className="text-muted-foreground">Invalid parameters</p>
      </div>
    );
  }

  // The existing full-month export is intentionally independent of column filters.
  type ExportLine = { date: string; type: string; particulars: string; debit: number; credit: number; balance: number };
  const exportLines: ExportLine[] = data
    ? [
        { date: "", type: "", particulars: "Opening Balance", debit: 0, credit: 0, balance: data.openingBalance },
        ...fullRows.map((v) => ({
          date: formatShortDate(v.date),
          type: v.voucherType,
          particulars: v.particulars,
          debit: v.debit,
          credit: v.credit,
          balance: v.runningBalance,
        })),
      ]
    : [];

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="sm:px-4 sm:pt-4">
        <PageHeader
          title={data?.account?.name || "Loading..."}
          onBack={() => navigate(`${routePrefix}/ledger-monthly/${accountId}`)}
          meta={<span>Ledger Vouchers</span>}
        >
          <PeriodFilter value={periodFilter} onChange={setPeriodFilter} data-testid="ledger-vouchers-period-filter" />
          <RowsExportMenu
            title={`${data?.account?.name ?? "Ledger"} Vouchers`}
            sheetName="Ledger Vouchers"
            rows={exportLines}
            columns={[
              { header: "Date", value: (line) => line.date },
              { header: "Type", value: (line) => line.type },
              { header: "Particulars", value: (line) => line.particulars },
              { header: "Debit", value: (line) => (line.debit > 0 ? line.debit : null), type: "number" },
              { header: "Credit", value: (line) => (line.credit > 0 ? line.credit : null), type: "number" },
              {
                header: "Balance",
                value: (line) => (line.balance === 0 ? null : Math.abs(line.balance)),
                type: "number",
              },
              { header: "Dr/Cr", value: (line) => (line.balance === 0 ? "" : line.balance >= 0 ? "Cr" : "Dr") },
            ]}
            footer={
              data
                ? [
                    "Current Balance",
                    null,
                    null,
                    data.totals.debit > 0 ? data.totals.debit : null,
                    data.totals.credit > 0 ? data.totals.credit : null,
                    data.closingBalance === 0 ? null : Math.abs(data.closingBalance),
                    data.closingBalance === 0 ? "" : data.closingBalance >= 0 ? "Cr" : "Dr",
                  ]
                : undefined
            }
            period={{ from: periodFilter.fromDate, to: periodFilter.toDate }}
            resource="erp.accounts"
          />
        </PageHeader>
      </div>

      <div className="space-y-6 sm:p-4">
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-[400px] w-full" />
          </div>
        ) : isError && !data ? (
          <ErrorState onAction={() => void refetch()} actionLabel="Try again" />
        ) : data ? (
          <>
            {/* Vouchers Table */}
            <Card>
              <CardHeader className="pb-0">
                <div className="flex justify-between items-start">
                  <div>
                    <CardTitle className="text-lg flex items-center gap-2">
                      <FileText className="h-5 w-5" />
                      Ledger: {data.account.name}
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">
                      1/{data.monthName.substring(0, 3)}/{data.year} to {new Date(data.year, data.month, 0).getDate()}/
                      {data.monthName.substring(0, 3)}/{data.year}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm text-muted-foreground">
                      {visibleRows.length}
                      {menus.active ? ` of ${fullRows.length}` : ""} voucher(s)
                      {menus.active && <span className="block">Totals and export stay full month</span>}
                    </p>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-4">
                {(() => {
                  const formatBal = (bal: number) =>
                    bal === 0 ? "—" : `${formatAmount(Math.abs(bal))} ${bal >= 0 ? "Cr" : "Dr"}`;
                  return (
                    <div className="border rounded-lg overflow-x-auto max-sm:border-0">
                      {(isPhone || menus.active) && (
                        <div className="flex flex-wrap items-center gap-2 px-2 py-1">
                          {isPhone &&
                            ledgerVoucherFields.map((field) => (
                              <span key={field}>{menus.render(field, "mobile")}</span>
                            ))}
                          {menus.active && (
                            <Button type="button" size="sm" variant="ghost" onClick={menus.clear}>
                              Clear column filters
                            </Button>
                          )}
                        </div>
                      )}
                      <ErpListTable pageKey="ledger-vouchers" mobileLayout="cards" scrollLabel="Ledger vouchers">
                        <TableHeader className="sticky top-0 z-30 bg-background">
                          <TableRow className="bg-muted/50">
                            <TableHead className="w-28">{isPhone ? "Date" : menus.render("date", "desktop")}</TableHead>
                            <TableHead className="w-28">{isPhone ? "Type" : menus.render("kind", "desktop")}</TableHead>
                            <TableHead className="hidden sm:table-cell">
                              {isPhone ? "Particulars" : menus.render("particulars", "desktop")}
                            </TableHead>
                            <TableHead className="text-right w-32">Debit</TableHead>
                            <TableHead className="text-right w-32">Credit</TableHead>
                            <TableHead className="text-right w-36">Balance</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {/* Opening Balance Row */}
                          <TableRow className="bg-muted/20 font-semibold">
                            <TableCell className="text-sm text-muted-foreground" colSpan={3}>
                              Opening Balance
                            </TableCell>
                            <TableCell className="text-right font-mono text-sm text-muted-foreground">—</TableCell>
                            <TableCell className="text-right font-mono text-sm text-muted-foreground">—</TableCell>
                            <TableCell className="text-right font-mono text-sm">
                              {formatBal(data.openingBalance)}
                            </TableCell>
                          </TableRow>
                          {visibleRows.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={6} className="text-center py-8">
                                <p className="text-muted-foreground">
                                  {menus.active
                                    ? "No vouchers match the column filters"
                                    : "No vouchers found for this month"}
                                </p>
                              </TableCell>
                            </TableRow>
                          ) : (
                            visibleRows.map((voucher) => (
                              <TableRow
                                key={voucher.id}
                                className="cursor-pointer hover-elevate"
                                onClick={() => handleVoucherClick(voucher.voucherId)}
                                data-testid={`row-voucher-${voucher.voucherId}`}
                              >
                                <TableCell className="font-mono text-sm whitespace-nowrap">
                                  {formatShortDate(voucher.date)}
                                </TableCell>
                                <TableCell>
                                  <Badge
                                    variant="secondary"
                                    className={`text-xs ${voucherTypeColors[voucher.voucherType] || ""}`}
                                  >
                                    {voucher.voucherType}
                                  </Badge>
                                  {isPhone && (
                                    <span className="block text-xs text-muted-foreground">{voucher.particulars}</span>
                                  )}
                                </TableCell>
                                <TableCell className="text-sm hidden sm:table-cell">{voucher.particulars}</TableCell>
                                <TableCell className="text-right font-mono text-sm">
                                  {voucher.debit > 0 ? (
                                    formatAmount(voucher.debit)
                                  ) : (
                                    <span className="text-muted-foreground">—</span>
                                  )}
                                </TableCell>
                                <TableCell className="text-right font-mono text-sm">
                                  {voucher.credit > 0 ? (
                                    formatAmount(voucher.credit)
                                  ) : (
                                    <span className="text-muted-foreground">—</span>
                                  )}
                                </TableCell>
                                <TableCell className="text-right font-mono text-sm">
                                  {formatBal(voucher.runningBalance)}
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                        <tfoot className="sticky bottom-0 z-20 bg-background">
                          <TableRow className="border-t bg-muted/20 text-sm">
                            <TableCell colSpan={3} className="text-right text-muted-foreground font-medium">
                              Opening Balance:
                            </TableCell>
                            <TableCell className="text-right font-mono text-muted-foreground">—</TableCell>
                            <TableCell className="text-right font-mono text-muted-foreground">—</TableCell>
                            <TableCell className="text-right font-mono">{formatBal(data.openingBalance)}</TableCell>
                          </TableRow>
                          <TableRow className="bg-muted/10 text-sm">
                            <TableCell colSpan={3} className="text-right text-muted-foreground font-medium">
                              Current Total:
                            </TableCell>
                            <TableCell className="text-right font-mono font-semibold">
                              {data.totals.debit > 0 ? formatAmount(data.totals.debit) : "—"}
                            </TableCell>
                            <TableCell className="text-right font-mono font-semibold">
                              {data.totals.credit > 0 ? formatAmount(data.totals.credit) : "—"}
                            </TableCell>
                            <TableCell className="text-right font-mono text-muted-foreground">—</TableCell>
                          </TableRow>
                          <TableRow className="bg-muted/30 font-bold text-sm">
                            <TableCell colSpan={3} className="text-right text-muted-foreground font-semibold">
                              Current Balance:
                            </TableCell>
                            <TableCell className="text-right font-mono text-muted-foreground">—</TableCell>
                            <TableCell className="text-right font-mono text-muted-foreground">—</TableCell>
                            <TableCell
                              className={`text-right font-mono ${data.closingBalance >= 0 ? "" : "text-destructive"}`}
                            >
                              {formatBal(data.closingBalance)}
                            </TableCell>
                          </TableRow>
                        </tfoot>
                      </ErpListTable>
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          </>
        ) : (
          <Card>
            <CardContent className="p-8 text-center">
              <p className="text-muted-foreground">No data available</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
