/**
 * Location sales transactions (ERP sales details dialog). The list is the
 * complete company-scoped location transactions response for the chosen
 * period. Date, Customer, Payment Account, Items and
 * Quantity filter the loaded rows; Amount is never a filter option. The count
 * and totals follow the visible transactions.
 */
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatSalesDetailsAmount, formatSalesDetailsTotal } from "../salesDetailsAmounts";
import type { POSTransaction } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog, analyticsText } from "@/i18n/catalog/analytics";

const paymentAccount = (t: POSTransaction) => t.paymentAccountName || t.cashAccountName || null;

export const locationSalesTransactionColumns = defineLoadedTableColumns(
  ["date", "customer", "paymentAccount", "items", "quantity"] as const,
  {
    get date() {
      return analyticsText("analytics.date");
    },
    get customer() {
      return analyticsText("analytics.customer");
    },
    get paymentAccount() {
      return analyticsText("analytics.paymentAccount");
    },
    get items() {
      return analyticsText("analytics.items");
    },
    get quantity() {
      return analyticsText("analytics.quantity");
    },
  },
  { date: "date", customer: "text", paymentAccount: "text", items: "number", quantity: "number" },
  {
    date: (t: POSTransaction) => t.voucherDate?.slice(0, 10) || null,
    customer: (t: POSTransaction) => t.customerName || null,
    paymentAccount,
    items: (t: POSTransaction) => String(t.itemCount),
    quantity: (t: POSTransaction) => String(t.totalQuantity),
  }
);

type SalesCurrency = ReturnType<typeof useCurrencyContext>;

interface TransactionFormatters {
  currency: SalesCurrency;
  formatDisplayDate: (value: string) => string;
  onOpenDay: (voucherDate: string) => void;
}

function transactionColumns({ currency, formatDisplayDate, onOpenDay }: TransactionFormatters) {
  return [
    {
      id: "date",
      header: analyticsText("analytics.date"),
      phone: "title",
      cell: (t) => (
        <button
          type="button"
          className="text-start hover:underline text-primary cursor-pointer"
          onClick={() => onOpenDay(t.voucherDate)}
        >
          {formatDisplayDate(t.voucherDate)}
        </button>
      ),
    },
    {
      id: "customer",
      header: analyticsText("analytics.customer"),
      className: "text-muted-foreground",
      value: (t) => t.customerName || "—",
    },
    {
      id: "paymentAccount",
      header: analyticsText("analytics.paymentAccount"),
      className: "text-muted-foreground text-sm",
      value: (t) => paymentAccount(t) || "—",
    },
    { id: "items", header: analyticsText("analytics.items"), numeric: true, value: (t) => t.itemCount },
    { id: "quantity", header: analyticsText("analytics.quantity"), numeric: true, value: (t) => t.totalQuantity },
    {
      id: "amount",
      header: analyticsText("analytics.amount"),
      numeric: true,
      className: "font-mono",
      value: (t) => t.totalAmount,
      cell: (t) => formatSalesDetailsAmount(t, currency),
    },
  ] satisfies DataTableColumn<POSTransaction>[];
}

/** Count, quantity and amount totals of the visible transactions. */
function TransactionTotals({ visible, currency }: { visible: POSTransaction[]; currency: SalesCurrency }) {
  const { t: mt } = useModuleTranslation(analyticsCatalog);
  return (
    <div className="border-t pt-4 shrink-0" data-testid="location-sales-transaction-totals">
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{mt("analytics.totalTransactions")}</span>
        <span className="font-medium">{visible.length}</span>
      </div>
      <div className="flex justify-between text-sm mt-2">
        <span className="text-muted-foreground">{mt("analytics.totalQuantity")}</span>
        <span className="font-medium">{visible.reduce((sum, t) => sum + t.totalQuantity, 0)}</span>
      </div>
      <div className="flex justify-between text-sm mt-2">
        <span className="text-muted-foreground">{mt("analytics.totalAmount")}</span>
        <span className="font-mono font-medium">{formatSalesDetailsTotal(visible, currency)}</span>
      </div>
    </div>
  );
}

export function LocationSalesTransactions({
  transactions,
  scope,
  formatDisplayDate,
  onOpenDay,
}: Omit<TransactionFormatters, "currency"> & {
  transactions: POSTransaction[];
  scope: string;
}) {
  const { t: mt } = useModuleTranslation(analyticsCatalog);
  const rules = useToolbarColumnRules(
    transactions,
    locationSalesTransactionColumns,
    scope,
    "location-sales-transactions",
    mt("analytics.salesTransactionColumnFilters")
  );
  const visible = rules.filteredRows;
  const currency = useCurrencyContext();
  const columns = transactionColumns({ currency, formatDisplayDate, onOpenDay });
  return (
    <>
      <div className="shrink-0">{rules.controls}</div>
      <div className="overflow-y-auto flex-1 min-h-0">
        <DataTable
          columns={columns}
          rows={visible}
          rowKey={(t) => t.id}
          rowProps={(t) => ({ "data-testid": `location-sales-transaction-${t.id}` })}
          emptyMessage={mt("analytics.noTransactionsMatchThe")}
          aria-label={mt("analytics.salesTransactions")}
        />
      </div>

      <TransactionTotals visible={visible} currency={currency} />
    </>
  );
}
