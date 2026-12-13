import Decimal from "decimal.js";
import { draftCurrencyMetadata, projectDraftPrice } from "@shared/posDraftCurrency";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { posText } from "@/i18n/catalog/pos";
import type { PosDraftSummary, SaleRow } from "../pos-components/posTypes";
import { formatNumber } from "@/lib/format/numbers";

export type DraftMoneyView = { activeCurrency: string; exchangeRate: number | null };

export function draftSaveFields(view?: DraftMoneyView) {
  if (!view) return {};
  const metadata = draftCurrencyMetadata(view.activeCurrency, view.exchangeRate);
  if (!metadata) throw new Error("An approved exchange rate is required to save this draft.");
  return metadata;
}

export function draftSaveItems(rows: SaleRow[], view?: DraftMoneyView) {
  return rows.map((row) => {
    if (!view)
      return {
        stockItemId: row.stockItemId,
        quantity: row.quantity.toString(),
        rate: row.rate.toString(),
        amount: row.amount.toString(),
      };
    const unit = new Decimal(view.activeCurrency === "USD" ? row.rateUSD : row.rate).toDecimalPlaces(
      6,
      Decimal.ROUND_HALF_UP
    );
    const quantity = new Decimal(row.quantity);
    return {
      stockItemId: row.stockItemId,
      quantity: quantity.toString(),
      rate: unit.toFixed(6),
      amount: quantity.times(unit).toFixed(2, Decimal.ROUND_HALF_UP),
    };
  });
}

export function draftItemFingerprint(rows: SaleRow[], view?: DraftMoneyView) {
  return rows.map((row) => ({
    id: row.stockItemId,
    qty: row.quantity,
    rate: view?.activeCurrency === "USD" ? row.rateUSD : row.rate,
  }));
}

/** The original draft total remains identifiable; a cross-currency summary
 * is an estimate until the draft is opened and its lines rounded separately. */
export function draftTotalLabel(draft: PosDraftSummary, amount: number, view?: DraftMoneyView): string {
  const source = draft.currencyCode;
  if (!source)
    return (
      formatNumber(amount, { language: "en", minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
      " (" +
      posText("pos.pOSDialogs.currencyUnrecorded") +
      ")"
    );
  const original = formatMoneyDisplay(amount, { currency: source });
  if (!view || source === view.activeCurrency) return original;
  try {
    const { rate } = projectDraftPrice(amount, source, view.activeCurrency, view.exchangeRate);
    return (
      formatMoneyDisplay(rate, { currency: view.activeCurrency }) +
      " " +
      posText("pos.pOSDialogs.approximate") +
      " · " +
      original
    );
  } catch {
    return original;
  }
}
