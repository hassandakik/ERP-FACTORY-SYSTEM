// Extracted from ./SupplierDetailDialog.tsx to keep that module under the source-size cap.
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DollarSign, ExternalLink, EyeOff, FileText } from "lucide-react";
import { format } from "date-fns";
import { type SupplierPurchaseOrder } from "./supplierDisplay";
import { voucherTypePillClass } from "@/lib/statusColors";
import { useSupplierDetailDialogState, type SupplierDetailTab } from "./useSupplierDetailDialogState";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { supplierLedgerColumns } from "./supplierColumns";

const supplierPoColumns = defineLoadedTableColumns(
  ["container", "importDate", "company", "destination"] as const,
  {
    container: "Container",
    importDate: "Import Date",
    company: "Company",
    destination: "Destination",
  },
  { container: "text", importDate: "date", company: "text", destination: "text" },
  {
    container: (row: SupplierPurchaseOrder) => row.containerNumber || null,
    importDate: (row: SupplierPurchaseOrder) => row.importDate || null,
    company: (row: SupplierPurchaseOrder) => row.companyName || null,
    destination: (row: SupplierPurchaseOrder) => row.destinationCompanyName || "Unassigned",
  }
);

export function SupplierDetailDialogTabsSection({
  destinationFilter,
  dialogTab,
  displayedRows,
  filteredLedgerRows,
  formatAmount,
  grandTotal,
  hiddenCount,
  hidePayments,
  ledgerLoading,
  onContainerClick,
  onDialogTabChange,
  onPOClick,
  onToggleHidePayments,
  onTransactionClick,
  openingEntry,
  posLoading,
  runningDestinationNet,
  sortedPOs,
  supplier,
  companyFilter,
  dateFilter,
}: Pick<
  ReturnType<typeof useSupplierDetailDialogState>,
  | "destinationFilter"
  | "dialogTab"
  | "displayedRows"
  | "filteredLedgerRows"
  | "formatAmount"
  | "grandTotal"
  | "hiddenCount"
  | "hidePayments"
  | "ledgerLoading"
  | "onContainerClick"
  | "onDialogTabChange"
  | "onPOClick"
  | "onToggleHidePayments"
  | "onTransactionClick"
  | "openingEntry"
  | "posLoading"
  | "runningDestinationNet"
  | "sortedPOs"
  | "supplier"
  | "companyFilter"
  | "dateFilter"
>) {
  const poHeaders = useLoadedTableColumnMenus(
    sortedPOs,
    supplierPoColumns,
    `supplier-pos:${supplier?.id ?? "none"}:${companyFilter}:${destinationFilter}:${dateFilter}`,
    "supplier-pos"
  );
  const displayedPOs = poHeaders.filteredRows;
  const ledgerRules = useLedgerRules(displayedRows, supplier, companyFilter, destinationFilter, dateFilter, hidePayments);
  const shownLedgerRows = ledgerRules.filteredRows;
  return (
    <Tabs
      value={dialogTab}
      onValueChange={(v) => onDialogTabChange(v as SupplierDetailTab)}
      className="flex-1 flex flex-col overflow-hidden min-h-0"
    >
      <div className="px-6 pt-3 pb-0 shrink-0 flex items-center gap-3 flex-wrap">
        <TabsList className="min-w-0 flex-1" aria-label="Supplier details">
          <TabsTrigger value="transactions" data-testid="tab-transactions">
            <DollarSign className="h-3.5 w-3.5 me-1.5" />
            Transactions
          </TabsTrigger>
          <TabsTrigger value="purchase-orders" data-testid="tab-purchase-orders">
            <FileText className="h-3.5 w-3.5 me-1.5" />
            Purchase Orders {sortedPOs.length > 0 && `(${sortedPOs.length})`}
          </TabsTrigger>
        </TabsList>
        {dialogTab === "transactions" && (
          <Button
            variant={hidePayments ? "default" : "outline"}
            size="sm"
            className="text-xs gap-1.5 ms-auto"
            onClick={onToggleHidePayments}
            data-testid="button-hide-payments"
          >
            <EyeOff className="h-3.5 w-3.5" />
            {hidePayments ? `Payments hidden (${hiddenCount})` : "Hide Payments"}
          </Button>
        )}
      </div>

      {/* Transactions tab */}
      <TabsContent value="transactions" className="mt-0 px-6 pb-5 pt-3 flex-1 overflow-hidden">
        {ledgerLoading ? (
          renderSupplierDetailDialogTabsSectionDiv()
        ) : filteredLedgerRows.length === 0 && !openingEntry ? (
          <div className="border rounded-lg bg-muted/20 flex flex-col items-center justify-center py-16 gap-3 text-center">
            <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-medium">No transactions</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                No transactions found for the selected company, destination, or date
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {openingEntry && (
              <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-4 py-2.5">
                <span className="text-xs font-medium text-muted-foreground">Opening Balance</span>
                <span className="font-mono font-semibold text-sm">{formatAmount(openingEntry.balance)}</span>
              </div>
            )}
            {ledgerRules.controls}
            <Table wrapperClassName="max-h-[calc(90vh-390px)]" mobileLayout="cards">
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="h-9 text-xs font-semibold">Date</TableHead>
                  <TableHead className="h-9 text-xs font-semibold">Company</TableHead>
                  <TableHead className="h-9 text-xs font-semibold">Destination</TableHead>
                  <TableHead className="h-9 text-xs font-semibold">Type</TableHead>
                  <TableHead className="h-9 text-xs font-semibold">Ref</TableHead>
                  <TableHead className="h-9 text-xs font-semibold text-end">Debit</TableHead>
                  <TableHead className="h-9 text-xs font-semibold text-end">Credit</TableHead>
                  <TableHead className="h-9 text-xs font-semibold text-end">
                    {destinationFilter === "all" ? "Balance" : "Net"}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ledgerRules.noMatches ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-10 text-sm text-muted-foreground">
                      No transactions match the column filters.
                    </TableCell>
                  </TableRow>
                ) : displayedRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-10 text-sm text-muted-foreground">
                      {hidePayments && filteredLedgerRows.length > 0
                        ? "All transactions are payments — toggle off to show them."
                        : "No transactions in this period"}
                    </TableCell>
                  </TableRow>
                ) : (
                  shownLedgerRows.map((txn, idx: number) => {
                    const isPayment = txn.voucherType === "Payment" || txn.debit > 0;
                    return (
                      <TableRow key={`${txn.type}-${txn.docNumber}-${idx}`} className="text-xs">
                        <TableCell className="py-2.5 font-mono text-muted-foreground whitespace-nowrap">
                          {txn.date ? format(new Date(txn.date), "dd MMM yyyy") : "-"}
                        </TableCell>
                        <TableCell className="py-2.5">
                          <Badge variant="secondary" className="text-xs">
                            {txn.companyName}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2.5">{txn.destinationCompanyName || "Unassigned"}</TableCell>
                        <TableCell className="py-2.5">
                          <Badge
                            variant="secondary"
                            className={`text-xs ${voucherTypePillClass(isPayment ? "Payment" : txn.voucherType, "")}`}
                          >
                            {isPayment ? "Payment" : txn.voucherType}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2.5">
                          {txn.containerNumber ? (
                            <button
                              onClick={() => onContainerClick(txn)}
                              className="font-mono text-xs text-primary hover:underline cursor-pointer flex items-center gap-1"
                              data-testid={`link-container-${idx}`}
                            >
                              {txn.containerNumber}
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </button>
                          ) : (
                            <button
                              onClick={() => onTransactionClick(txn)}
                              className="text-xs text-muted-foreground hover:text-primary hover:underline cursor-pointer flex items-center gap-1"
                              data-testid={`link-transaction-${idx}`}
                            >
                              {txn.docNumber || "-"}
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </button>
                          )}
                        </TableCell>
                        <TableCell className="py-2.5 text-end font-mono">
                          {txn.debit > 0 ? formatAmount(txn.debit) : "—"}
                        </TableCell>
                        <TableCell className="py-2.5 text-end font-mono">
                          {txn.credit > 0 ? formatAmount(txn.credit) : "—"}
                        </TableCell>
                        <TableCell className="py-2.5 text-end font-mono font-semibold">
                          {formatAmount(
                            destinationFilter === "all" ? txn.balance : (runningDestinationNet.get(txn) ?? 0)
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </TabsContent>

      {/* Purchase Orders tab */}
      <TabsContent value="purchase-orders" className="mt-0 px-6 pb-5 pt-3 flex-1 overflow-hidden">
        {posLoading ? (
          <div className="border rounded-lg overflow-hidden">
            <div className="bg-muted/40 px-4 py-2.5 border-b flex gap-6">
              {[160, 120, 100, 100].map((w, i) => (
                <Skeleton key={i} className="h-3.5 rounded-sm" style={{ width: w }} />
              ))}
            </div>
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="px-4 py-3.5 border-b last:border-b-0 flex gap-6 items-center">
                {[160, 120, 100, 100].map((w, j) => (
                  <Skeleton key={j} className="h-3 rounded-sm" style={{ width: w }} />
                ))}
              </div>
            ))}
          </div>
        ) : sortedPOs.length === 0 ? (
          <div className="border rounded-lg bg-muted/20 flex flex-col items-center justify-center py-16 gap-3 text-center">
            <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
              <FileText className="w-5 h-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-medium">No purchase orders</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                No purchase orders found for the selected company, destination, or date
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {poHeaders.active && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>
                  Showing {displayedPOs.length} of {sortedPOs.length} purchase orders. Grand Total remains the full
                  selected supplier scope.
                </span>
                <button type="button" className="underline" onClick={poHeaders.clear}>
                  Clear column filters
                </button>
              </div>
            )}
            <div className="flex flex-wrap gap-1 sm:hidden" aria-label="Supplier purchase order column filters">
              {supplierPoColumns.fields.map((field) => poHeaders.render(field, "mobile"))}
            </div>
            <Table mobileLayout="cards" data-mobile-card-density="compact" wrapperClassName="max-h-[calc(90vh-340px)]">
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="h-9 text-xs font-semibold">
                    <span className="sm:hidden">Container</span>
                    <span className="hidden sm:inline">{poHeaders.render("container", "desktop")}</span>
                  </TableHead>
                  <TableHead className="h-9 text-xs font-semibold">
                    <span className="sm:hidden">Import Date</span>
                    <span className="hidden sm:inline">{poHeaders.render("importDate", "desktop")}</span>
                  </TableHead>
                  <TableHead className="h-9 text-xs font-semibold">
                    <span className="sm:hidden">Company</span>
                    <span className="hidden sm:inline">{poHeaders.render("company", "desktop")}</span>
                  </TableHead>
                  <TableHead className="h-9 text-xs font-semibold">
                    <span className="sm:hidden">Destination</span>
                    <span className="hidden sm:inline">{poHeaders.render("destination", "desktop")}</span>
                  </TableHead>
                  <TableHead className="h-9 text-xs font-semibold text-end">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {displayedPOs.map((po, idx: number) => (
                  <TableRow key={po.id} className="text-sm cursor-pointer" onClick={() => onPOClick(po)}>
                    <TableCell className="py-3">
                      {po.containerId ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onContainerClick(po);
                          }}
                          className="flex items-center gap-1.5 font-mono font-semibold text-primary hover:underline"
                          data-testid={`link-po-container-${idx}`}
                        >
                          {po.containerNumber || "-"}
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        </button>
                      ) : (
                        <span className="font-mono font-semibold">{po.containerNumber || "-"}</span>
                      )}
                    </TableCell>
                    <TableCell className="py-3 font-mono text-sm text-muted-foreground">
                      {po.importDate ? format(new Date(po.importDate), "dd MMM yyyy") : "-"}
                    </TableCell>
                    <TableCell className="py-3">
                      <Badge variant="secondary" className="text-xs">
                        {po.companyName}
                      </Badge>
                    </TableCell>
                    <TableCell className="py-3 text-sm">{po.destinationCompanyName || "Unassigned"}</TableCell>
                    <TableCell className="py-3 text-end font-mono font-semibold">
                      {formatAmount(po.totalAmount)}
                    </TableCell>
                  </TableRow>
                ))}
                {displayedPOs.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                      No purchase orders match these column rules.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <div className="flex justify-end">
              <div className="flex items-center gap-2 rounded-lg border bg-muted/30 px-4 py-2 text-sm">
                <span className="text-muted-foreground">
                  {sortedPOs.length} PO{sortedPOs.length === 1 ? "" : "s"} · Grand Total
                </span>
                <span className="font-mono font-semibold">{formatAmount(grandTotal)}</span>
              </div>
            </div>
          </div>
        )}
      </TabsContent>
    </Tabs>
  );
}

function useLedgerRules(
  displayedRows: import("./supplierDisplay").SupplierLedgerRow[],
  supplier: import("./supplierDisplay").SupplierWithStats | null,
  companyFilter: string,
  destinationFilter: string,
  dateFilter: import("./ledgerSummaries").SupplierDateFilter,
  hidePayments: boolean
) {
  return useToolbarColumnRules(
    displayedRows,
    supplierLedgerColumns,
    `supplier-ledger:${supplier?.id ?? "none"}:${companyFilter}:${destinationFilter}:${dateFilter}:${hidePayments}`,
    "supplier-ledger",
    "Supplier transactions"
  );
}

function renderSupplierDetailDialogTabsSectionDiv() {
  return (
    <div className="border rounded-lg overflow-hidden">
      <div className="bg-muted/40 px-4 py-2.5 border-b flex gap-6">
        {[80, 100, 120, 80, 150, 80, 80, 80].map((w, i) => (
          <Skeleton key={i} className="h-3.5 rounded-sm" style={{ width: w }} />
        ))}
      </div>
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div key={i} className="px-4 py-3 border-b last:border-b-0 flex gap-6 items-center">
          {[80, 100, 120, 80, 150, 80, 80, 80].map((w, j) => (
            <Skeleton key={j} className="h-3 rounded-sm" style={{ width: w }} />
          ))}
        </div>
      ))}
    </div>
  );
}
