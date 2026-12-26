import { formatDatePattern } from "@/lib/format/dates";
import type { SupplierLedgerRow } from "@/pages/suppliers/supplierDisplay";
import type { DataTableColumn } from "@/components/ui/data-table";
import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
import { useLedgerRules } from "./useLedgerRules";
// Extracted from ./SupplierDetailDialog.tsx to keep that module under the source-size cap.
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable } from "@/components/ui/data-table";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DollarSign, ExternalLink, EyeOff, FileText } from "lucide-react";

import { voucherTypePillClass } from "@/lib/statusColors";
import { useSupplierDetailDialogState, type SupplierDetailTab } from "./useSupplierDetailDialogState";
import { useSupplierOrderMenus, SupplierOrderTable } from "./SupplierOrderTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog, SuppliersMessage, suppliersText } from "@/i18n/catalog/suppliers";

type SupplierDetailDialogTabsRow = { txn: SupplierLedgerRow; isPayment: boolean };

const DATE_TO_TYPE_COLUMNS: DataTableColumn<SupplierDetailDialogTabsRow>[] = [
  {
    id: "date",
    header: uiLabel("date"),
    className: "py-2.5 font-mono text-muted-foreground whitespace-nowrap",
    cell: ({ txn }) => (txn.date ? formatDatePattern(new Date(txn.date), "dd MMM yyyy") : "-"),
  },
  {
    id: "company",
    header: uiLabel("company"),
    className: "py-2.5",
    cell: ({ txn }) => (
      <Badge variant="secondary" className="text-xs">
        {txn.companyName}
      </Badge>
    ),
  },
  {
    id: "destination",
    header: uiLabel("destination"),
    className: "py-2.5",
    cell: ({ txn }) => txn.destinationCompanyName || suppliersText("suppliers.unassigned"),
  },
  {
    id: "type",
    header: uiLabel("type"),
    className: "py-2.5",
    cell: ({ txn, isPayment }) => (
      <Badge
        variant="secondary"
        className={`text-xs ${voucherTypePillClass(isPayment ? "Payment" : txn.voucherType, "")}`}
      >
        {isPayment ? <SuppliersMessage k="suppliers.payment" /> : txn.voucherType}
      </Badge>
    ),
  },
];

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
  const { t, tNode } = useModuleTranslation(suppliersCatalog);
  const poHeaders = useSupplierOrderMenus(sortedPOs, supplier, companyFilter, destinationFilter, dateFilter);
  const ledgerRules = useLedgerRules({
    displayedRows,
    supplier,
    companyFilter,
    destinationFilter,
    dateFilter,
    hidePayments,
  });
  const shownLedgerRows = ledgerRules.filteredRows;
  const emptyLedgerMessage =
    hidePayments && filteredLedgerRows.length > 0
      ? t("suppliers.allTransactionsArePayments")
      : t("suppliers.noTransactionsInPeriod");
  function renderSupplierLedger() {
    return (
      <DataTable
        columns={[
          ...DATE_TO_TYPE_COLUMNS,
          {
            id: "ref",
            header: t("suppliers.ref"),
            className: "py-2.5",
            cell: ({ txn }, idx) => {
              return txn.containerNumber ? (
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
              );
            },
          },
          {
            id: "debit",
            header: uiLabel("debit"),
            numeric: true,
            className: "py-2.5 font-mono",
            cell: ({ txn }) => (txn.debit > 0 ? formatAmount(txn.debit) : "—"),
          },
          {
            id: "credit",
            header: uiLabel("credit"),
            numeric: true,
            className: "py-2.5 font-mono",
            cell: ({ txn }) => (txn.credit > 0 ? formatAmount(txn.credit) : "—"),
          },
          {
            id: "all",
            header: destinationFilter === "all" ? t("suppliers.balance") : t("suppliers.net"),
            numeric: true,
            className: "py-2.5 font-mono font-semibold",
            cell: ({ txn }) =>
              formatAmount(destinationFilter === "all" ? txn.balance : (runningDestinationNet.get(txn) ?? 0)),
          },
        ]}
        rows={shownLedgerRows.map((txn) => {
          const isPayment = txn.voucherType === "Payment" || txn.debit > 0;
          return { txn, isPayment };
        })}
        rowKey={({ txn }, idx) => `${txn.type}-${txn.docNumber}-${idx}`}
        emptyMessage={ledgerRules.noMatches ? t("suppliers.noTransactionsMatchThe") : emptyLedgerMessage}
        rowProps={() => ({ className: "text-xs" })}
        wrapperClassName="max-h-[calc(90vh-390px)]"
      />
    );
  }
  return (
    <Tabs
      value={dialogTab}
      onValueChange={(v) => onDialogTabChange(v as SupplierDetailTab)}
      className="flex-1 flex flex-col overflow-hidden min-h-0"
    >
      <div className="px-6 pt-3 pb-0 shrink-0 flex items-center gap-3 flex-wrap">
        <TabsList className="min-w-0 flex-1" aria-label={t("suppliers.supplierDetails")}>
          <TabsTrigger value="transactions" data-testid="tab-transactions">
            <DollarSign className="h-3.5 w-3.5 me-1.5" />
            {t("suppliers.transactions")}
          </TabsTrigger>
          <TabsTrigger value="purchase-orders" data-testid="tab-purchase-orders">
            <FileText className="h-3.5 w-3.5 me-1.5" />
            {tNode("suppliers.purchaseOrders", { value: sortedPOs.length > 0 ? `(${sortedPOs.length})` : "" })}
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
            {hidePayments
              ? t("suppliers.paymentsHidden", { hiddenCount: String(hiddenCount) })
              : t("suppliers.hidePayments")}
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
              <p className="text-sm font-medium">{t("suppliers.noTransactions")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{t("suppliers.noTransactionsFoundFor")}</p>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {openingEntry && (
              <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-4 py-2.5">
                <span className="text-xs font-medium text-muted-foreground">{uiLabel("openingBalance")}</span>
                <span className="font-mono font-semibold text-sm">{formatAmount(openingEntry.balance)}</span>
              </div>
            )}
            {ledgerRules.controls}
            {renderSupplierLedger()}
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
              <p className="text-sm font-medium">{t("suppliers.noPurchaseOrders")}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{t("suppliers.noPurchaseOrdersFound")}</p>
            </div>
          </div>
        ) : (
          <SupplierOrderTable {...{ poHeaders, sortedPOs, onPOClick, onContainerClick, formatAmount, grandTotal }} />
        )}
      </TabsContent>
    </Tabs>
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
