import { normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import type { UsdReportProjection } from "@/lib/usdReportProjection";
import {
  daybookViewAmount,
  formatDaybookOriginal,
  formatDaybookViewAmount,
  type DaybookMoney,
} from "./daybookViewMoney";
import type { ApiValue, VoucherViewEntry } from "./entry-views/types";

type Side = "debit" | "credit";

function present(value: ApiValue): value is string | number {
  return value != null && String(value).trim() !== "" && Number.isFinite(Number(value));
}

function readVoucherSideAmounts(row: VoucherViewEntry, side: Side) {
  return side === "debit"
    ? { legacy: row.debitAmount, native: row.transactionDebitAmount, base: row.baseDebitAmount }
    : { legacy: row.creditAmount, native: row.transactionCreditAmount, base: row.baseCreditAmount };
}

function nativeVoucherMoney(currency: string, native: string | number, base: ApiValue): DaybookMoney {
  const code = normalizeAccountingCurrencyAlias(currency);
  return {
    currencyCode: code,
    amountCurrency: native,
    amountUsd: present(base) ? base : code === "USD" ? native : undefined,
  };
}

/** Native and booked USD are separate, never label USD ledger legs as native. */
export function voucherSideMoney(row: VoucherViewEntry, side: Side, headerCurrency: string): DaybookMoney {
  const { legacy, native, base } = readVoucherSideAmounts(row, side);
  // Keep the existing permission-redacted zero rows zero, even if the API
  // includes other historical fields alongside them.
  if (!present(legacy) || Number(legacy) === 0) {
    return { currencyCode: "USD", amountCurrency: "0", amountUsd: "0" };
  }
  if (row.transactionCurrency && present(native) && Number(native) !== 0) {
    return nativeVoucherMoney(row.transactionCurrency, native, base);
  }
  if (present(base)) return { currencyCode: "USD", amountCurrency: base, amountUsd: base };
  const code = normalizeAccountingCurrencyAlias(headerCurrency);
  return { currencyCode: code, amountCurrency: legacy, amountUsd: code === "USD" ? legacy : undefined };
}

/** Keep the original denomination alongside a translated amount. Missing
 * historical base evidence must not manufacture a current-rate conversion. */
export function formatVoucherSide(money: DaybookMoney, projection: UsdReportProjection): string {
  const view = daybookViewAmount(money, projection);
  const original = formatDaybookOriginal(money.amountCurrency ?? "", money.currencyCode);
  if (money.currencyCode === projection.currencyCode) return original;
  if (view === null) return original;
  return formatDaybookViewAmount(view, projection) + " (" + original + ")";
}
