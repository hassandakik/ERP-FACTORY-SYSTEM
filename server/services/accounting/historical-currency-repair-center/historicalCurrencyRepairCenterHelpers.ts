// Extracted from ./historicalCurrencyRepairCenter.ts
import crypto from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { pool } from "../../../db";
import { normalizeOpeningBalanceCurrency } from "../openingBalanceCurrency";
import { normalizeVoucherEntryAmounts } from "../currencyAmounts";

export type HistoricalRepairKind =
  "voucherEntry" | "ledger" | "bank" | "customer" | "supplier" | "employee" | "fixedAsset";

export interface HistoricalRepairInput {
  kind: HistoricalRepairKind;
  id: number;
  currency: string;
  historicalRate: string | number;
  transactionDebitAmount?: string | number;
  transactionCreditAmount?: string | number;
  nativeAmount?: string | number;
  baseAmount?: string | number;
  side?: "Dr" | "Cr";
  note?: string;
}

export interface HistoricalRepairCase {
  kind: HistoricalRepairKind;
  id: number;
  label: string;
  currency: string | null;
  rawAmount: string | null;
  currentRate: string | null;
  currentBaseAmount: string | null;
  voucherId?: number;
  voucherDate?: string;
  debitAmount?: string | null;
  creditAmount?: string | null;
  transactionDebitAmount?: string | null;
  transactionCreditAmount?: string | null;
  side?: string | null;
  versionTag: string;
}

interface OpeningConfig {
  table: string;
  labelColumn: string;
  amountColumn: string;
  nativeColumn: string;
  currencyColumn: string;
  rateColumn: string;
  baseColumn: string;
  sideColumn?: string;
  companyColumn?: string;
  deletedColumn?: string;
}

export const OPENING_CONFIG: Record<Exclude<HistoricalRepairKind, "voucherEntry">, OpeningConfig> = {
  ledger: {
    table: "ledger_accounts",
    labelColumn: "name",
    amountColumn: "opening_balance",
    nativeColumn: "opening_balance_native_amount",
    currencyColumn: "opening_balance_currency",
    rateColumn: "opening_balance_historical_rate",
    baseColumn: "opening_balance_base_amount",
    sideColumn: "opening_balance_side",
    companyColumn: "company_id",
    deletedColumn: "deleted_at",
  },
  bank: {
    table: "bank_accounts",
    labelColumn: "name",
    amountColumn: "opening_balance",
    nativeColumn: "opening_balance_native_amount",
    currencyColumn: "opening_balance_currency",
    rateColumn: "opening_balance_historical_rate",
    baseColumn: "opening_balance_base_amount",
    sideColumn: "opening_balance_side",
    companyColumn: "company_id",
    deletedColumn: "deleted_at",
  },
  customer: {
    table: "customers",
    labelColumn: "legal_name",
    amountColumn: "opening_balance",
    nativeColumn: "opening_balance_native_amount",
    currencyColumn: "opening_balance_currency",
    rateColumn: "opening_balance_historical_rate",
    baseColumn: "opening_balance_base_amount",
    sideColumn: "opening_balance_side",
    companyColumn: "company_id",
    deletedColumn: "deleted_at",
  },
  supplier: {
    table: "suppliers",
    labelColumn: "legal_name",
    amountColumn: "opening_balance",
    nativeColumn: "opening_balance_native_amount",
    currencyColumn: "opening_balance_currency",
    rateColumn: "opening_balance_historical_rate",
    baseColumn: "opening_balance_base_amount",
    sideColumn: "opening_balance_side",
    deletedColumn: "deleted_at",
  },
  employee: {
    table: "employees",
    labelColumn: "CONCAT_WS(' ', first_name, last_name)",
    amountColumn: "opening_balance",
    nativeColumn: "opening_balance_native_amount",
    currencyColumn: "opening_balance_currency",
    rateColumn: "opening_balance_historical_rate",
    baseColumn: "opening_balance_base_amount",
    sideColumn: "opening_balance_side",
    companyColumn: "company_id",
    deletedColumn: "deleted_at",
  },
  fixedAsset: {
    table: "fixed_assets",
    labelColumn: "name",
    amountColumn: "purchase_amount",
    nativeColumn: "purchase_native_amount",
    currencyColumn: "purchase_currency",
    rateColumn: "purchase_historical_rate",
    baseColumn: "purchase_base_amount",
    companyColumn: "company_id",
  },
};

export function stableFingerprint(value: unknown): string {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function versionTag(row: Record<string, unknown>): string {
  return stableFingerprint(row);
}

export async function loadVoucherEntryCase(
  companyId: number,
  id: number,
  client: Pool | PoolClient = pool
): Promise<HistoricalRepairCase | null> {
  const result = await client.query(
    `SELECT ve.id, ve.voucher_id, v.voucher_date, v.currency AS voucher_currency,
            ve.transaction_currency, ve.transaction_debit_amount, ve.transaction_credit_amount,
            ve.base_debit_amount, ve.base_credit_amount, ve.historical_exchange_rate,
            ve.debit_amount, ve.credit_amount, COALESCE(ve.narration, v.description, v.voucher_number) AS label
       FROM voucher_entries ve
       JOIN vouchers v ON v.id = ve.voucher_id
      WHERE ve.id = $1 AND v.company_id = $2 AND v.deleted_at IS NULL AND v.optional = false
      LIMIT 1`,
    [id, companyId]
  );
  const row = result.rows[0];
  if (!row) return null;
  const snapshot = {
    id: row.id,
    voucherId: row.voucher_id,
    voucherDate: row.voucher_date,
    currency: row.transaction_currency || row.voucher_currency || "USD",
    transactionDebitAmount: row.transaction_debit_amount,
    transactionCreditAmount: row.transaction_credit_amount,
    baseDebitAmount: row.base_debit_amount,
    baseCreditAmount: row.base_credit_amount,
    historicalRate: row.historical_exchange_rate,
    debitAmount: row.debit_amount,
    creditAmount: row.credit_amount,
  };
  return {
    kind: "voucherEntry",
    id: row.id,
    label: row.label || `Voucher entry #${row.id}`,
    currency: snapshot.currency,
    rawAmount: String(Number(row.debit_amount || 0) + Number(row.credit_amount || 0)),
    currentRate: row.historical_exchange_rate,
    currentBaseAmount: String(Number(row.base_debit_amount || 0) + Number(row.base_credit_amount || 0)),
    voucherId: row.voucher_id,
    voucherDate: String(row.voucher_date),
    debitAmount: row.debit_amount,
    creditAmount: row.credit_amount,
    transactionDebitAmount: row.transaction_debit_amount,
    transactionCreditAmount: row.transaction_credit_amount,
    versionTag: versionTag(snapshot),
  };
}

export function normalizePlanAfter(
  input: HistoricalRepairInput,
  before: HistoricalRepairCase,
  baseCurrency: string
): Record<string, string | null> {
  const currency = String(input.currency || before.currency || "")
    .trim()
    .toUpperCase();
  if (!currency) throw new Error(`${input.kind} #${input.id}: currency is required`);
  if (input.kind === "voucherEntry") {
    const normalized = normalizeVoucherEntryAmounts({
      transactionCurrency: currency,
      baseCurrency,
      transactionDebitAmount:
        input.transactionDebitAmount ?? before.transactionDebitAmount ?? before.debitAmount ?? "0",
      transactionCreditAmount:
        input.transactionCreditAmount ?? before.transactionCreditAmount ?? before.creditAmount ?? "0",
      historicalRate: input.historicalRate,
    });
    return {
      transactionCurrency: normalized.transactionCurrency,
      transactionDebitAmount: normalized.transactionDebitAmount,
      transactionCreditAmount: normalized.transactionCreditAmount,
      baseDebitAmount: normalized.baseDebitAmount,
      baseCreditAmount: normalized.baseCreditAmount,
      historicalExchangeRate: normalized.historicalExchangeRate,
      rateConvention: normalized.rateConvention,
      debitAmount: normalized.debitAmount,
      creditAmount: normalized.creditAmount,
    };
  }
  const normalized = normalizeOpeningBalanceCurrency({
    openingBalance: input.nativeAmount ?? before.rawAmount ?? "0",
    openingBalanceCurrency: currency,
    openingBalanceHistoricalRate: input.historicalRate,
    openingBalanceBaseAmount: input.baseAmount,
    baseCurrency,
  });
  return {
    nativeAmount: normalized.openingBalanceNativeAmount,
    currency: normalized.openingBalanceCurrency,
    historicalRate: normalized.openingBalanceHistoricalRate,
    baseAmount: normalized.openingBalanceBaseAmount,
    side: input.kind === "supplier" || input.kind === "employee" ? "Cr" : (input.side ?? before.side ?? "Dr"),
  };
}
