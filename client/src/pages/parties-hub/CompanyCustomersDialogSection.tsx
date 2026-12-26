import type { LedgerLine } from "./LedgerLine";
// Extracted from ./Customers.tsx to keep that module under the source-size cap.
import { Button } from "@/components/ui/button";
import { drCrClass } from "@/lib/formatNumber";
import { Building2, Printer, Wallet } from "lucide-react";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/page-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";
import { useCompanyCustomersState } from "./useCompanyCustomersState";
import { voucherTypePillClass } from "@/lib/statusColors";
import { useMemo } from "react";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { customerStatementColumns } from "./customerColumns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { partiesHubCatalog, partiesHubText, PartiesHubMessage } from "@/i18n/catalog/parties-hub";

export function CompanyCustomersDialogSection({
  formatHistoricalBaseAmount,
  ledgerTxns,
  retailHistory,
  retailHistoryError,
  retailHistoryLoading,
  selectedCompany,
  setStatementCustomer,
  statementCustomer,
  txnsLoading,
}: Pick<
  ReturnType<typeof useCompanyCustomersState>,
  | "formatHistoricalBaseAmount"
  | "ledgerTxns"
  | "retailHistory"
  | "retailHistoryError"
  | "retailHistoryLoading"
  | "selectedCompany"
  | "setStatementCustomer"
  | "statementCustomer"
  | "txnsLoading"
>) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(partiesHubCatalog);
  const statement = useMemo(() => {
    const sorted = [...ledgerTxns].sort(
      (a, b) => new Date(a.voucherDate).getTime() - new Date(b.voucherDate).getTime()
    );
    const totalDr = sorted.reduce((s, t) => s + parseFloat(t.debitAmount || "0"), 0);
    const totalCr = sorted.reduce((s, t) => s + parseFloat(t.creditAmount || "0"), 0);
    const closingBalance = statementCustomer?.balance || 0;
    const openingBalance = closingBalance - totalDr + totalCr;
    let running = openingBalance;
    const lines: LedgerLine[] = [
      ...(openingBalance !== 0 ? [{ key: "opening", balance: openingBalance, dr: 0, cr: 0 }] : []),
      ...sorted.map((t, i) => {
        const dr = parseFloat(t.debitAmount || "0");
        const cr = parseFloat(t.creditAmount || "0");
        running = running + dr - cr;
        return { key: String(t.entryId ?? i), txn: t, dr, cr, balance: running };
      }),
    ];
    const closingSide = statementCustomer?.balanceSide || "Dr";
    const txnLines = lines.filter((line) => line.txn);
    const openingLines = lines.filter((line) => !line.txn);
    return { sorted, totalDr, totalCr, closingBalance, txnLines, openingLines, closingSide };
  }, [ledgerTxns, statementCustomer]);
  const { sorted, totalDr, totalCr, closingBalance, closingSide } = statement;
  const statementRules = useToolbarColumnRules(
    statement.txnLines,
    customerStatementColumns,
    `customer-statement:${selectedCompany?.id ?? "none"}:${statementCustomer?.id ?? "none"}`,
    "customer-statement",
    mt("parties-hub.customerStatement")
  );
  const lines = [...statement.openingLines, ...statementRules.filteredRows];
  const renderDataTable = () =>
    retailHistoryLoading ? (
      <Skeleton className="h-12 w-full" />
    ) : retailHistoryError ? (
      <p className="text-xs text-destructive">{mt("parties-hub.couldNotLoadRetail")}</p>
    ) : !retailHistory?.sales.length && !retailHistory?.returns.length ? (
      <p className="text-xs text-muted-foreground">{mt("parties-hub.noRetailPosPurchases")}</p>
    ) : (
      <DataTable
        className="text-xs"
        wrapperClassName="rounded-lg"
        rows={[
          ...(retailHistory?.sales ?? []).map((sale) => ({
            key: `sale-${sale.id}`,
            createdAt: sale.createdAt,
            label: mt("parties-hub.saleNumber", { id: String(sale.id) }),
            status: sale.status,
            amount: sale.totalAmount,
          })),
          ...(retailHistory?.returns ?? []).map((entry) => ({
            key: `return-${entry.id}`,
            createdAt: entry.createdAt,
            label: mt("parties-hub.returnOfSale", { id: String(entry.id), saleId: String(entry.saleId ?? "—") }),
            status: mt("parties-hub.refund"),
            amount: entry.refundAmount,
          })),
        ]}
        rowKey={(row) => row.key}
        rowProps={(row) => ({ "data-testid": `retail-customer-${row.key}` })}
        columns={[
          {
            id: "date",
            header: mt("parties-hub.date"),
            className: "whitespace-nowrap",
            cell: (row) => format(new Date(row.createdAt), "dd/MM/yyyy"),
          },
          { id: "transaction", header: mt("parties-hub.transaction"), phone: "title", cell: (row) => row.label },
          { id: "status", header: mt("parties-hub.status"), cell: (row) => row.status },
          {
            id: "amount",
            header: mt("parties-hub.amount"),
            numeric: true,
            className: "font-mono",
            cell: (row) => formatHistoricalBaseAmount(row.amount),
          },
        ]}
      />
    );
  return (
    <Dialog open={!!statementCustomer} onOpenChange={(open) => !open && setStatementCustomer(null)}>
      <DialogContent className="max-w-3xl w-[95vw] max-h-[85vh] overflow-hidden flex flex-col gap-4">
        <DialogHeader className="pb-0">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4 text-muted-foreground" />
            {statementCustomer?.legalName}
          </DialogTitle>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-1.5 text-sm">
              <Wallet className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-muted-foreground">{mt("parties-hub.balance")}</span>
              <span className={`font-mono font-semibold ${drCrClass(statementCustomer?.balanceSide || "Dr")}`}>
                {formatHistoricalBaseAmount(statementCustomer?.balance || 0)}
              </span>
              <Badge variant="secondary" className={`text-xs ${drCrClass(statementCustomer?.balanceSide || "Dr")}`}>
                {statementCustomer?.balanceSide || mt("parties-hub.dr")}
              </Badge>
            </div>
            {!txnsLoading && (
              <span className="rounded-full border bg-muted/40 px-2.5 py-0.5 text-xs text-muted-foreground font-medium">
                {mtNode("parties-hub.transactions", { count: ledgerTxns.length })}
              </span>
            )}
          </div>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto min-h-0">
          {txnsLoading ? (
            <div className="space-y-2">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : sorted.length === 0 ? (
            <NoTransactionsSection />
          ) : (
            <div className="space-y-2">
              {statementRules.controls}
              <DataTable
                className="text-xs"
                wrapperClassName="rounded-xl"
                rows={lines}
                rowKey={(line) => line.key}
                rowProps={(line) => ({
                  className: line.txn ? "hover:bg-muted/40" : "text-muted-foreground italic",
                })}
                columns={[
                  {
                    id: "date",
                    header: mt("parties-hub.date"),
                    className: "py-2 font-mono whitespace-nowrap",
                    footer: mt("parties-hub.total"),
                    cell: (line) =>
                      line.txn?.voucherDate ? format(new Date(line.txn.voucherDate), "yyyy-MM-dd") : "—",
                  },
                  {
                    id: "type",
                    header: mt("parties-hub.type"),
                    className: "py-2",
                    cell: (line) =>
                      !line.txn ? null : line.txn.voucherType ? (
                        <Badge
                          variant="secondary"
                          className={`text-xs ${voucherTypePillClass(line.txn.voucherType, "")}`}
                        >
                          {line.txn.voucherType}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      ),
                  },
                  {
                    id: "description",
                    header: mt("parties-hub.description"),
                    phone: "title",
                    className: (line) => (line.txn ? "py-2 text-muted-foreground max-w-[160px] truncate" : "py-2"),
                    cell: (line) =>
                      line.txn
                        ? line.txn.narration || line.txn.voucherDescription || "—"
                        : mt("parties-hub.openingBalance"),
                  },
                  {
                    id: "debit",
                    header: mt("parties-hub.debit"),
                    numeric: true,
                    className: "py-2 font-mono",
                    footerClassName: "font-mono",
                    footer: formatHistoricalBaseAmount(totalDr),
                    cell: (line) => (line.dr > 0 ? formatHistoricalBaseAmount(line.dr) : ""),
                  },
                  {
                    id: "credit",
                    header: mt("parties-hub.credit"),
                    numeric: true,
                    className: "py-2 font-mono",
                    footerClassName: "font-mono",
                    footer: formatHistoricalBaseAmount(totalCr),
                    cell: (line) => (line.cr > 0 ? formatHistoricalBaseAmount(line.cr) : ""),
                  },
                  {
                    id: "balance",
                    header: mt("parties-hub.balance"),
                    numeric: true,
                    className: "py-2 font-mono font-medium",
                    footerClassName: "font-mono",
                    footer: (
                      <>
                        {formatHistoricalBaseAmount(Math.abs(closingBalance))}
                        <span className={`text-xs font-semibold ms-1 ${drCrClass(closingSide)}`}>{closingSide}</span>
                      </>
                    ),
                    cell: (line) => (
                      <>
                        {formatHistoricalBaseAmount(Math.abs(line.balance))}
                        {line.txn && (
                          <span className={`text-xs font-semibold ms-1 ${drCrClass(line.balance >= 0 ? "Dr" : "Cr")}`}>
                            {line.balance >= 0 ? mt("parties-hub.dr") : mt("parties-hub.cr")}
                          </span>
                        )}
                      </>
                    ),
                  },
                  {
                    id: "print",
                    header: "",
                    label: mt("parties-hub.print"),
                    phone: "actions",
                    className: "py-2 w-8",
                    cell: (line) =>
                      line.txn?.voucherType === "Sales" && line.txn.voucherId ? renderPrintInvoice(line) : null,
                  },
                ]}
              />
            </div>
          )}
          {selectedCompany?.companyType === "retail" && statementCustomer && (
            <section className="mt-4 space-y-2 border-t pt-3" data-testid="retail-customer-purchases">
              {renderCompanyCustomersDialogSectionDiv()}
              {renderDataTable()}
            </section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function NoTransactionsSection() {
  const { t: mt } = useModuleTranslation(partiesHubCatalog);
  return (
    <EmptyState
      icon={Building2}
      title={mt("parties-hub.noTransactions")}
      description={mt("parties-hub.noLedgerEntriesFound")}
      className="py-10"
    />
  );
}

function renderPrintInvoice(line: LedgerLine) {
  return (
    <Button
      size="icon"
      variant="ghost"
      className="h-6 w-6"
      title={partiesHubText("parties-hub.printInvoice")}
      aria-label={partiesHubText("parties-hub.print")}
      data-testid={`btn-print-invoice-${line.txn.voucherId}`}
      onClick={() => window.open(`/api/pos/invoice/${line.txn?.voucherId}/pdf`, "_blank")}
    >
      <Printer className="h-3 w-3" />
    </Button>
  );
}

function renderCompanyCustomersDialogSectionDiv() {
  return (
    <div>
      <h3 className="text-sm font-semibold">
        <PartiesHubMessage k="parties-hub.retailPosPurchasesAnd" />
      </h3>
      <p className="text-xs text-muted-foreground">
        <PartiesHubMessage k="parties-hub.paidPurchasesAppearHere" />
      </p>
    </div>
  );
}
