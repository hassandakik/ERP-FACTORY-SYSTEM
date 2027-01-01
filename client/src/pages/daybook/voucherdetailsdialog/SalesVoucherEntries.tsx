/**
 * Sales / POS voucher body: payment account card, keyboard hint, the profit
 * filtered item table and its totals footer.
 *
 * Split out of VoucherDetailsDialog.tsx unchanged. Cost, price, profit and the
 * Hassan's columns stay behind the same non-POS-user gate, and the totals are
 * still computed over the *filtered* rows, matching the original.
 */
import { usePartnerTexts } from "@/hooks/usePartnerName";
import type { ViewVoucherEntry } from ".././types";
import { formatNumber } from "@/lib/format/numbers";
import { salesLines } from "./utils";
import { daybookCatalog, DaybookMessage } from "@/i18n/catalog/daybook";
import { DataTable } from "@/components/ui/data-table";

type ProfitFilter = "all" | "gain" | "loss" | "even";

function profitColor(profit: number): string {
  if (profit > 0.01) return "text-success-soft-foreground";
  if (profit < -0.01) return "text-destructive";
  return "text-muted-foreground";
}

const AMOUNT = { numeric: true, className: "font-mono", footerClassName: "font-mono" } as const;
const MUTED_AMOUNT = {
  numeric: true,
  className: "font-mono text-muted-foreground",
  footerClassName: "font-mono text-muted-foreground",
} as const;

export function SalesVoucherEntries({
  viewVoucherEntries,
  viewProfitFilter,
  isPOSUser,
  cashAccountBalance,
  entryBalances,
  selectedDialogRow,
  setSelectedDialogRow,
  formatAmount,
}: {
  viewVoucherEntries: ViewVoucherEntry[];
  viewProfitFilter: ProfitFilter;
  isPOSUser: boolean;
  cashAccountBalance: string;
  entryBalances: Record<number, string>;
  selectedDialogRow: number | null;
  setSelectedDialogRow: (n: number | null) => void;
  formatAmount: (amt: number | string | null | undefined) => string;
}) {
  const { t, partner } = usePartnerTexts(daybookCatalog);
  const salesItems = salesLines(viewVoucherEntries);
  const ledgerEntries = viewVoucherEntries.filter((e) => !e.isStockItem && !e.stockItemId);
  const filteredItems = salesLines(viewVoucherEntries, viewProfitFilter);
  const paymentEntry = ledgerEntries.find((e) => parseFloat(e.debitAmount || "0") > 0) || ledgerEntries[0];
  const hasHassans = !isPOSUser && salesItems.some((e) => e.hassansPrice != null || e.hassansProfit != null);
  const totalQty = filteredItems.reduce((s, e) => s + parseFloat(e.quantity || "0"), 0);
  const totalAmt = filteredItems.reduce((s, e) => s + parseFloat(e.totalAmount || e.totalSales || "0"), 0);
  const totalCost = filteredItems.reduce(
    (s, e) => s + parseFloat(e.costPrice || "0") * parseFloat(e.quantity || "0"),
    0
  );
  const totalProfit = filteredItems.reduce((s, e) => s + parseFloat(e.profit || "0"), 0);
  const totalHassansPrice = filteredItems.reduce(
    (s, e) => s + parseFloat(e.hassansPrice || "0") * parseFloat(e.quantity || "0"),
    0
  );
  const totalHassansProfit = filteredItems.reduce((s, e) => s + parseFloat(e.hassansProfit || "0"), 0);
  const totalHassansPercentage = totalHassansPrice > 0 ? (totalHassansProfit / totalHassansPrice) * 100 : 0;
  return (
    <div>
      {/* Payment account card */}
      {renderPaymentEntry(paymentEntry, isPOSUser, cashAccountBalance, entryBalances)}
      {/* Keyboard hint */}
      {!isPOSUser && (
        <p className="text-xs text-muted-foreground text-end px-4 py-1.5 border-b">{t("daybook.hoverUseSelectAlt")}</p>
      )}
      {/* Items table */}
      <DataTable
        rows={filteredItems}
        rowKey={(entry) => entry.id}
        emptyMessage={t("daybook.noItemsFoundVoucher")}
        rowProps={(_entry, index) => ({
          "data-dialog-row": index,
          className: selectedDialogRow === index ? "bg-accent/40" : "",
          onClick: () => setSelectedDialogRow(index),
        })}
        columns={[
          {
            id: "item",
            header: t("daybook.itemName"),
            className: "font-medium",
            cell: (entry) => entry.stockItemName || entry.accountName,
            footer: isPOSUser ? undefined : t("daybook.total"),
          },
          {
            ...AMOUNT,
            id: "quantity",
            header: t("daybook.qty"),
            cell: (entry) => parseFloat(entry.quantity || "0"),
            footer: isPOSUser ? undefined : totalQty,
            footerClassName: "font-mono text-muted-foreground",
          },
          !isPOSUser && {
            ...AMOUNT,
            id: "price",
            header: t("daybook.price"),
            cell: (entry) => (entry.rate != null ? formatAmount(entry.rate) : "-"),
          },
          !isPOSUser && {
            ...MUTED_AMOUNT,
            id: "cost",
            header: t("daybook.cost"),
            cell: (entry) => (entry.costPrice != null ? formatAmount(parseFloat(entry.costPrice)) : "-"),
            footer: formatAmount(totalCost),
          },
          !isPOSUser && {
            ...AMOUNT,
            id: "total",
            header: t("daybook.total"),
            cell: (entry) => formatAmount(entry.totalAmount || entry.totalSales),
            footer: formatAmount(totalAmt),
          },
          !isPOSUser && {
            id: "profit",
            header: t("daybook.profit"),
            numeric: true,
            className: (entry) => `font-mono font-semibold ${profitColor(parseFloat(entry.profit || "0"))}`,
            cell: (entry) => formatAmount(parseFloat(entry.profit || "0")),
            footer: formatAmount(totalProfit),
            footerClassName: `font-mono ${profitColor(totalProfit)}`,
          },
          hasHassans && {
            ...MUTED_AMOUNT,
            id: "hassansPrice",
            header: t("daybook.hassansPrice", partner),
            cell: (entry) => (entry.hassansPrice != null ? formatAmount(entry.hassansPrice) : "-"),
            footer: formatAmount(totalHassansPrice),
          },
          hasHassans && {
            ...MUTED_AMOUNT,
            id: "hassansProfit",
            header: t("daybook.hassansProfit", partner),
            cell: (entry) => (entry.hassansProfit != null ? formatAmount(entry.hassansProfit) : "-"),
            footer: formatAmount(totalHassansProfit),
            footerClassName: `font-mono ${profitColor(totalHassansProfit)}`,
          },
          hasHassans && {
            ...MUTED_AMOUNT,
            id: "hassansPercentage",
            header: t("daybook.hassans", partner),
            cell: (entry) =>
              entry.hassansPercentage != null ? `${parseFloat(entry.hassansPercentage).toFixed(1)}%` : "-",
            footer: `${totalHassansPercentage.toFixed(1)}%`,
          },
        ]}
      />
    </div>
  );
}

function renderPaymentEntry(
  paymentEntry: ViewVoucherEntry,
  isPOSUser: boolean,
  cashAccountBalance: string,
  entryBalances: Record<number, string>
) {
  return (
    paymentEntry && (
      <div className="flex items-center justify-between px-4 py-3 border-b bg-muted/20">
        <p className="font-semibold text-sm">{paymentEntry.accountName}</p>
        {!isPOSUser && (
          <div className="text-sm text-end">
            <span className="text-xs text-muted-foreground me-1">
              <DaybookMessage k="daybook.balanceNote" />
            </span>
            <span className="font-mono font-semibold">
              ${" "}
              {formatNumber(parseFloat(cashAccountBalance || entryBalances[paymentEntry.id] || "0"), {
                minimumFractionDigits: 0,
                maximumFractionDigits: 0,
              })}
            </span>
          </div>
        )}
      </div>
    )
  );
}
