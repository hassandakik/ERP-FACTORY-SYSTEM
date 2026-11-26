/**
 * Excel stores only 15 significant decimal digits reliably. Never truncate a
 * raw database export just to make a cell numeric. PostgreSQL field metadata
 * determines which columns are numeric; the legacy in-memory builder uses
 * a small, schema-reviewed fallback for known fields.
 */
import Decimal from "decimal.js";

export function exactExcelDecimal(value: unknown): unknown {
  if (typeof value !== "string" || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return value;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || (parsed !== 0 && Math.abs(parsed) < 2.2250738585072014e-308)) return value;
  const decimal = new Decimal(value);
  if (decimal.sd() > 15 || !decimal.eq(parsed)) return value;
  return parsed;
}

const voucherEntryDecimals = [
  "debit_amount",
  "credit_amount",
  "transaction_debit_amount",
  "transaction_credit_amount",
  "base_debit_amount",
  "base_credit_amount",
  "historical_exchange_rate",
] as const;
const knownDecimals: Readonly<Record<string, readonly string[]>> = {
  Vouchers: ["total_amount", "exchange_rate"],
  "Voucher Entries": voucherEntryDecimals,
  "Supplier Transactions": voucherEntryDecimals,
  "Customer Transactions": voucherEntryDecimals,
  "Supplier Proforma Lines": ["qty", "weight_per_bale", "price_per_bale"],
  "Stock Items": ["selling_price", "opening_qty", "opening_rate", "opening_value"],
  "Purchase Order Items": ["quantity", "rate", "line_total"],
  "Offload Items": ["quantity", "rate", "total_value"],
  "Ledger Accounts": ["opening_balance"],
};

export function isKnownExportDecimal(sheet: string, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(knownDecimals, sheet) && knownDecimals[sheet].includes(key);
}
