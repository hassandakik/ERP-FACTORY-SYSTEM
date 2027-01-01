// Extracted from ./POSCustomers.tsx to keep that module under the source-size cap.
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { drCrClass } from "@/lib/balanceSide";
import { format } from "date-fns";
import type { ReactNode } from "react";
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

/** The balance brought forward, listed above the movements. */
const OPENING_ROW = { opening: true } as const;
type StatementRow = StatementDisplayRow | typeof OPENING_ROW;
const isOpening = (row: StatementRow): row is typeof OPENING_ROW => "opening" in row;

function StatementBalance({ amount, tone, side }: { amount: string; tone: string; side: string }) {
  return (
    <>
      {amount}
      <span className={`text-xs font-semibold ms-1 ${drCrClass(tone)}`}>{side}</span>
    </>
  );
}

function statementTableColumns({
  formatAmount,
  openingBalance,
  renderMenu,
  totals,
}: {
  formatAmount: ReturnType<typeof usePOSCustomersState>["formatAmount"];
  openingBalance: number;
  renderMenu: (field: "date" | "description") => ReactNode;
  totals: { totalDr: number; totalCr: number; closingBalance: number; closingSide: string | undefined };
}): DataTableColumn<StatementRow>[] {
  const amount = (value: string | null | undefined) => {
    const parsed = parseFloat(value || "0");
    return parsed > 0 ? formatAmount(parsed) : "";
  };
  const amountCell = {
    align: "end",
    className: "font-mono text-sm",
    footerClassName: "font-mono text-foreground",
  } as const;
  return [
    {
      id: "date",
      header: posText("pos.pOSCustomersDialogSection.date"),
      headerMenu: renderMenu("date"),
      className: "font-mono text-sm whitespace-nowrap",
      cell: (row) => (isOpening(row) || !row.voucherDate ? "—" : format(new Date(row.voucherDate), "yyyy-MM-dd")),
      footer: posText("pos.pOSCustomersDialogSection.total"),
    },
    {
      id: "description",
      header: posText("pos.pOSCustomersDialogSection.description"),
      headerMenu: renderMenu("description"),
      className: (row) => (isOpening(row) ? "italic" : "text-sm text-muted-foreground max-w-[200px] truncate"),
      cell: (row) => (isOpening(row) ? posText("pos.pOSCustomersDialogSection.openingBalance") : row.description),
    },
    {
      id: "debit",
      header: posText("pos.pOSCustomersDialogSection.debit"),
      cell: (row) => (isOpening(row) ? "" : amount(row.debitAmount)),
      footer: formatAmount(totals.totalDr),
      ...amountCell,
    },
    {
      id: "credit",
      header: posText("pos.pOSCustomersDialogSection.credit"),
      cell: (row) => (isOpening(row) ? "" : amount(row.creditAmount)),
      footer: formatAmount(totals.totalCr),
      ...amountCell,
    },
    {
      id: "balance",
      header: posText("pos.pOSCustomersDialogSection.balance2"),
      ...amountCell,
      className: (row) => (isOpening(row) ? "font-mono" : "font-mono text-sm font-medium"),
      cell: (row) =>
        isOpening(row) ? (
          formatAmount(Math.abs(openingBalance))
        ) : (
          <StatementBalance
            amount={formatAmount(Math.abs(row.runningBalance))}
            tone={row.runningBalance >= 0 ? "Dr" : "Cr"}
            side={posText(row.runningBalance >= 0 ? "pos.dr" : "pos.cr")}
          />
        ),
      footer: (
        <StatementBalance
          amount={formatAmount(Math.abs(totals.closingBalance))}
          tone={totals.closingSide || "Dr"}
          side={totals.closingSide || posText("pos.dr")}
        />
      ),
    },
  ];
}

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
  const columns = statementTableColumns({
    formatAmount,
    openingBalance,
    renderMenu: (field) => statementHeaders.render(field, "desktop"),
    totals: { totalDr, totalCr, closingBalance, closingSide: statementCustomer?.balanceSide },
  });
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
              <DataTable
                columns={columns}
                rows={[...(openingBalance !== 0 ? [OPENING_ROW] : []), ...statementHeaders.filteredRows]}
                rowKey={(row, index) => (isOpening(row) ? "opening" : (row.entryId ?? index))}
                rowProps={(row) => ({ className: isOpening(row) ? "text-muted-foreground text-sm" : undefined })}
                renderRowDetail={(row) =>
                  isOpening(row) && statementHeaders.filteredRows.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      {mt("pos.pOSCustomersDialogSection.noTransactionsMatchTheseColumnRules")}
                    </p>
                  ) : null
                }
                emptyMessage={mt("pos.pOSCustomersDialogSection.noTransactionsMatchTheseColumnRules")}
                footerWhenEmpty
              />
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
