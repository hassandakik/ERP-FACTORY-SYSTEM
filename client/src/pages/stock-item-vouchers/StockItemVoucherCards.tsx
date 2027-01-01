// The phone cards of StockItemVouchers.
import { formatCount, formatDate } from "@/lib/format";
import { displayedOutwardRate } from "@/pages/stock-item-history/stockItemHistoryColumnHeaders";
import type { Transaction } from "./StockItemVouchersTypes";
import type { useStockItemVouchersState } from "./useStockItemVouchersState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog } from "@/i18n/catalog/stock-items";
import type { Currency } from "@/contexts/CurrencyContextValueProvider";

type State = ReturnType<typeof useStockItemVouchersState>;

export function TransactionCard({
  txn,
  index,
  formatAmount,
  getTransactionEditUrl,
  handleParticularsClick,
}: Pick<State, "formatAmount" | "getTransactionEditUrl" | "handleParticularsClick"> & {
  txn: Transaction;
  index: number;
}) {
  return (
    <div
      className={`p-3 rounded-md border text-sm ${txn.isOpeningBalance ? "bg-muted/30" : ""}`}
      data-testid={`row-txn-${index}`}
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex-1 min-w-0">
          {getTransactionEditUrl(txn) ? (
            <button
              onClick={() => handleParticularsClick(txn)}
              className="text-start text-primary hover:underline cursor-pointer font-medium truncate block w-full"
              data-testid={`link-particulars-${index}`}
            >
              {txn.particulars}
            </button>
          ) : (
            <span className={`block truncate ${txn.isOpeningBalance ? "font-semibold" : "font-medium"}`}>
              {txn.particulars}
            </span>
          )}
          <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground">
            {!txn.isOpeningBalance && <span>{formatDate(txn.date)}</span>}
            <span>{txn.vchType}</span>
          </div>
        </div>
      </div>
      <MovementQuantities txn={txn} formatAmount={formatAmount} />
    </div>
  );
}

export function TotalsCard({
  totals,
  formatAmount,
}: Pick<State, "formatAmount"> & { totals: NonNullable<State["data"]>["totals"] }) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className="p-3 rounded-md border bg-muted/50 text-sm font-bold">
      <div className="mb-2">{t("stock-items.totals")}</div>
      <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-2 text-xs">
        <div>
          <div className="text-muted-foreground font-normal">{t("stock-items.inward")}</div>
          <div className="font-mono">{formatCount(totals.inwardQty, { zero: "" })}</div>
          <div className="font-mono text-muted-foreground font-normal">{formatAmount(totals.inwardValue)}</div>
        </div>
        <div>
          <div className="text-muted-foreground font-normal">{t("stock-items.outward")}</div>
          <div className="font-mono">{formatCount(totals.outwardQty, { zero: "" })}</div>
          <div className="font-mono text-muted-foreground font-normal">{formatAmount(totals.outwardValue)}</div>
        </div>
        <div>
          <div className="text-muted-foreground font-normal">{t("stock-items.closing")}</div>
          <div className="font-mono">{formatCount(totals.closingQty, { zero: "" })}</div>
          <div className="font-mono text-muted-foreground font-normal">{formatAmount(totals.closingValue)}</div>
        </div>
      </div>
    </div>
  );
}

function MovementQuantities({
  txn,
  formatAmount,
}: {
  txn: Transaction;
  formatAmount: (amount: number | string | null | undefined, currency?: Currency) => string;
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <div className="grid grid-cols-3 [&>*]:min-w-0 [&>*]:wrap-anywhere gap-2 text-xs">
      {(txn.inwardQty > 0 || txn.isOpeningBalance) && (
        <div>
          <div className="text-muted-foreground">{t("stock-items.in")}</div>
          <div className="font-mono">
            {formatCount(txn.inwardQty, { zero: "" })} @ {formatAmount(txn.inwardRate)}
          </div>
        </div>
      )}
      {txn.outwardQty > 0 && (
        <div>
          <div className="text-muted-foreground">{t("stock-items.out")}</div>
          <div className="font-mono">
            {formatCount(txn.outwardQty, { zero: "" })} @ {formatAmount(displayedOutwardRate(txn))}
          </div>
        </div>
      )}
      <div>
        <div className="text-muted-foreground">{t("stock-items.closing")}</div>
        <div className="font-mono font-medium">{formatCount(txn.closingQty, { zero: "" })}</div>
        <div className="font-mono text-muted-foreground">{formatAmount(txn.closingValue)}</div>
      </div>
    </div>
  );
}
