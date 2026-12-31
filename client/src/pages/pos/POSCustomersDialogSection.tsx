// Extracted from ./POSCustomers.tsx to keep that module under the source-size cap.
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { drCrClass } from "@/lib/balanceSide";
import { format } from "date-fns";
import { usePOSCustomersState } from "./usePOSCustomersState";
import { EmptyState } from "@/components/ui/page-state";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import type { POSCustomerLedgerRow } from "./usePOSCustomersState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";

type StatementDisplayRow = POSCustomerLedgerRow & { runningBalance: number; description: string };

const statementColumns = defineLoadedTableColumns(
  ["date", "description"] as const,
  {
    get date() {
      return posText("pos.date");
    },
    get description() {
      return posText("pos.description");
    },
  },
  { date: "date", description: "text" },
  {
    date: (row: StatementDisplayRow) => row.voucherDate || null,
    description: (row: StatementDisplayRow) => row.description,
  }
);

export function POSCustomersDialogSection({
  closingBalance,
  formatAmount,
  formatCashAmount,
  handlePrint,
  openingBalance,
  setStatementCustomer,
  sorted,
  statementCustomer,
  totalCr,
  totalDr,
  txnsLoading,
}: Pick<
  ReturnType<typeof usePOSCustomersState>,
  | "closingBalance"
  | "formatAmount"
  | "formatCashAmount"
  | "handlePrint"
  | "openingBalance"
  | "setStatementCustomer"
  | "sorted"
  | "statementCustomer"
  | "totalCr"
  | "totalDr"
  | "txnsLoading"
>) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(posCatalog);

  let running = openingBalance;
  const statementRows: StatementDisplayRow[] = sorted.map((transaction) => {
    const debit = parseFloat(String(transaction.debitAmount || "0"));
    const credit = parseFloat(String(transaction.creditAmount || "0"));
    running = running + debit - credit;
    return {
      ...transaction,
      runningBalance: running,
      description: transaction.narration || transaction.voucherDescription || transaction.voucherType || "—",
    };
  });
  const statementHeaders = useLoadedTableColumnMenus(
    statementRows,
    statementColumns,
    `pos-customer-statement:${statementCustomer?.id ?? "none"}`,
    "pos-customer-statement"
  );
  return (
    <Dialog open={!!statementCustomer} onOpenChange={(open) => !open && setStatementCustomer(null)}>
      <DialogContent className="max-w-3xl w-[95vw] max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <DialogTitle className="text-lg">{statementCustomer?.legalName}</DialogTitle>
              <div className="flex items-center gap-3 pt-1 text-sm text-muted-foreground">
                <span>
                  {mt("pos.pOSCustomersDialogSection.balance")}{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {formatCashAmount(statementCustomer?.balance || 0)}
                  </span>
                </span>
                <Badge variant="secondary" className={drCrClass(statementCustomer?.balanceSide || "Dr")}>
                  {statementCustomer?.balanceSide || mt("pos.dr")}
                </Badge>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <ExportButton
                kind="print"
                variant="outline"
                size="sm"
                onClick={() => handlePrint()}
                data-testid="button-print-statement"
              />
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto mt-2">
          {txnsLoading ? (
            <div className="space-y-2">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : sorted.length === 0 ? (
            <EmptyState title={mt("pos.pOSCustomersDialogSection.noTransactionsFound")} className="py-8" />
          ) : (
            <>
              {statementHeaders.active && (
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>
                    {mtNode("pos.pOSCustomersDialogSection.showingOfTransactionsRunningBalancesAnd", {
                      count: statementHeaders.filteredRows.length,
                      count2: statementRows.length,
                    })}
                  </span>
                  <button type="button" className="underline" onClick={statementHeaders.clear}>
                    {mt("pos.pOSCustomersDialogSection.clearColumnFilters")}
                  </button>
                </div>
              )}
              <PhoneFilterRow
                className="mb-2 sm:hidden"
                aria-label={mt("pos.pOSCustomersDialogSection.posCustomerStatementFilters")}
              >
                {statementColumns.fields.map((field) => statementHeaders.render(field, "mobile"))}
              </PhoneFilterRow>
              <Table mobileLayout="cards">
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      <span className="sm:hidden">{mt("pos.pOSCustomersDialogSection.date")}</span>
                      <span className="hidden sm:inline">{statementHeaders.render("date", "desktop")}</span>
                    </TableHead>
                    <TableHead>
                      <span className="sm:hidden">{mt("pos.pOSCustomersDialogSection.description")}</span>
                      <span className="hidden sm:inline">{statementHeaders.render("description", "desktop")}</span>
                    </TableHead>
                    <TableHead className="text-end">{mt("pos.pOSCustomersDialogSection.debit")}</TableHead>
                    <TableHead className="text-end">{mt("pos.pOSCustomersDialogSection.credit")}</TableHead>
                    <TableHead className="text-end">{mt("pos.pOSCustomersDialogSection.balance2")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {openingBalance !== 0 && (
                    <TableRow className="text-muted-foreground text-sm">
                      <TableCell>—</TableCell>
                      <TableCell className="italic">{mt("pos.pOSCustomersDialogSection.openingBalance")}</TableCell>
                      <TableCell />
                      <TableCell />
                      <TableCell className="text-end font-mono">{formatAmount(Math.abs(openingBalance))}</TableCell>
                    </TableRow>
                  )}
                  {statementHeaders.filteredRows.map((t, i) => {
                    const dr = parseFloat(t.debitAmount || "0");
                    const cr = parseFloat(t.creditAmount || "0");
                    return (
                      <TableRow key={t.entryId ?? i}>
                        <TableCell className="font-mono text-sm whitespace-nowrap">
                          {t.voucherDate ? format(new Date(t.voucherDate), "yyyy-MM-dd") : "—"}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground max-w-[200px] truncate">
                          {t.description}
                        </TableCell>
                        <TableCell className="text-end font-mono text-sm">{dr > 0 ? formatAmount(dr) : ""}</TableCell>
                        <TableCell className="text-end font-mono text-sm">{cr > 0 ? formatAmount(cr) : ""}</TableCell>
                        <TableCell className="text-end font-mono text-sm font-medium">
                          {formatAmount(Math.abs(t.runningBalance))}
                          <span
                            className={`text-xs font-semibold ms-1 ${drCrClass(t.runningBalance >= 0 ? "Dr" : "Cr")}`}
                          >
                            {t.runningBalance >= 0 ? mt("pos.dr") : mt("pos.cr")}
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {statementHeaders.filteredRows.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                        {mt("pos.pOSCustomersDialogSection.noTransactionsMatchTheseColumnRules")}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
                <TableHeader className="border-t-2">
                  <TableRow className="font-semibold">
                    <TableHead colSpan={2}>{mt("pos.pOSCustomersDialogSection.total")}</TableHead>
                    <TableHead className="text-end font-mono text-foreground">{formatAmount(totalDr)}</TableHead>
                    <TableHead className="text-end font-mono text-foreground">{formatAmount(totalCr)}</TableHead>
                    <TableHead className="text-end font-mono text-foreground">
                      {formatAmount(Math.abs(closingBalance))}
                      <span
                        className={`text-xs font-semibold ms-1 ${drCrClass(statementCustomer?.balanceSide || "Dr")}`}
                      >
                        {statementCustomer?.balanceSide || mt("pos.dr")}
                      </span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
              </Table>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
