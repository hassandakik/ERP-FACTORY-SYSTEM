// Extracted from ./factoryFxLegacyRepair.ts
import { createHash } from "node:crypto";
import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { type AuditActor } from "../../audit";
import {
  findFactoryFxRateOnOrBefore,
  storedFactoryFxRateOnOrBefore,
  type FactoryFxRateOnDate,
} from "../factoryFxRateOnDate";

export type Executor = typeof db | DbTransaction;

export type LegacyLineKind = "native" | "usd";

/** Where a line's rate comes from: its voucher, or the factory rate on or before the voucher date. */
export type LegacyRateSource = "line" | "dated-manual" | "dated-auto" | "approved-fixed";

/**
 * User-approved fixed USD rates for the historical EUR/AUD ledger cleanup.
 * These are NOT current exchange rates or a replacement for a normalized
 * transaction's immutable historical FX. Use only in the explicit repair mode.
 */
export const FACTORY_APPROVED_HISTORICAL_RATES = Object.freeze({
  EUR: "1.18",
  AUD: "0.75",
} as const);

export function approvedHistoricalRate(currency: string, enabled: boolean): Decimal | null {
  if (!enabled) return null;
  const code = currency.toUpperCase();
  const value = FACTORY_APPROVED_HISTORICAL_RATES[code as keyof typeof FACTORY_APPROVED_HISTORICAL_RATES];
  return value ? toMoney(value).toDecimalPlaces(10) : null;
}

export type LegacySkipReason =
  "RATE_NOT_SET" | "PERIOD_CLOSED" | "AMOUNT_NOT_RECOGNISED" | "AMOUNT_AMBIGUOUS" | "OTHER_LINE_NOT_REPAIRABLE";

export interface LegacyLinePlan {
  entryId: number;
  voucherId: number;
  voucherNumber: string;
  voucherDate: string;
  currency: string;
  /** The rate the line is converted at (USD per unit, 10 places); the voucher's own when there is none. */
  rate: string;
  rateSource: LegacyRateSource | null;
  /** For a dated factory rate, the date it applies from. */
  rateEffectiveDate: string | null;
  target: string;
  side: "debit" | "credit";
  storedAmount: string;
  kind: LegacyLineKind | null;
  skipReason: LegacySkipReason | null;
  /** The native amount the line will carry. */
  transactionAmount: string | null;
  /** The USD base (6 places) the line will carry. */
  baseAmount: string | null;
  /** debit_amount/credit_amount after the repair (cents). */
  newStoredAmount: string | null;
  /** Change of this line's USD figure, signed debit-positive. */
  usdChange: string | null;
}

export interface LegacyRepairPlan {
  companyId: number;
  legacyLines: number;
  repairableLines: number;
  repairableVouchers: number;
  skippedLines: number;
  skippedByReason: Record<string, number>;
  /** Net change of the ledger's USD figures by target, debit-positive. */
  usdChangeByTarget: Record<string, string>;
  /** Lines converted at a dated factory rate (their voucher had no rate of its own). */
  datedRateLines: number;
  /** Only EUR/AUD legacy lines use these rates when explicitly approved. */
  fixedRatesUsed: Record<string, string> | null;
  fixedRateLines: number;
  /** sha256 of what the apply would change; the apply refuses a different plan when given it. */
  planHash: string;
  lines: LegacyLinePlan[];
}

/** The plan re-derived inside the apply no longer matches the reviewed one. */
export class FactoryFxRepairPlanChangedError extends Error {
  readonly code = "FACTORY_FX_REPAIR_PLAN_CHANGED";
  constructor() {
    super("The repair plan changed since it was reviewed; review it again before applying");
  }
}

/** The apply was called without the reviewed plan's hash. */
export class FactoryFxRepairPlanHashRequiredError extends Error {
  readonly code = "FACTORY_FX_REPAIR_PLAN_HASH_REQUIRED";
  constructor() {
    super("The reviewed plan's planHash is required to apply the repair");
  }
}

export interface LegacyRow {
  id: number;
  voucher_id: number;
  voucher_number: string;
  voucher_date: string;
  currency: string;
  exchange_rate: string | null;
  total_amount: string | null;
  debit_amount: string | null;
  credit_amount: string | null;
  ledger_account_id: number | null;
  bank_account_id: number | null;
  factory_supplier_id: number | null;
  supplier_id: number | null;
  employee_id: number | null;
  customer_id: number | null;
  fixed_asset_id: number | null;
  period_closed: boolean;
}

export async function loadLegacyRows(executor: Executor, companyId: number, lock: boolean): Promise<LegacyRow[]> {
  const result = await executor.execute<LegacyRow & Record<string, unknown>>(sql`
    SELECT ve.id, ve.voucher_id, v.voucher_number, v.voucher_date::text AS voucher_date,
           UPPER(v.currency) AS currency, v.exchange_rate::text AS exchange_rate,
           v.total_amount::text AS total_amount,
           ve.debit_amount::text AS debit_amount, ve.credit_amount::text AS credit_amount,
           ve.ledger_account_id, ve.bank_account_id, ve.factory_supplier_id, ve.supplier_id,
           ve.employee_id, ve.customer_id, ve.fixed_asset_id,
           -- A voucher counts from its effective date (wave 10), so the closed
           -- period check reads COALESCE(effective_date, voucher_date) (wave 17 C).
           COALESCE(COALESCE(v.effective_date, v.voucher_date) <= (
             SELECT max(c.period_end_date) FROM fiscal_period_closures c
              WHERE c.company_id = v.company_id AND c.status = 'CLOSED'
           ), false) AS period_closed
      FROM voucher_entries ve
      JOIN vouchers v ON v.id = ve.voucher_id
     WHERE v.company_id = ${companyId}
       AND v.source_module = 'FACTORY'
       AND v.deleted_at IS NULL
       AND COALESCE(v.optional, false) = false
       AND ve.company_id = ${companyId}
       AND UPPER(COALESCE(v.currency, 'USD')) <> 'USD'
       AND ve.transaction_currency IS NULL
     ORDER BY v.id, ve.id
     ${lock ? sql`FOR UPDATE OF ve` : sql``}
  `);
  return result.rows as unknown as LegacyRow[];
}

export function targetOf(row: LegacyRow): string {
  if (row.factory_supplier_id) return `factorySupplier:${row.factory_supplier_id}`;
  if (row.customer_id) return `customer:${row.customer_id}`;
  if (row.supplier_id) return `supplier:${row.supplier_id}`;
  if (row.employee_id) return `employee:${row.employee_id}`;
  if (row.bank_account_id) return `bank:${row.bank_account_id}`;
  if (row.fixed_asset_id) return `fixedAsset:${row.fixed_asset_id}`;
  if (row.ledger_account_id) return `ledger:${row.ledger_account_id}`;
  return "none";
}

export const cents = (value: Decimal) => value.toDecimalPlaces(2);

export const base6 = (value: Decimal) => value.toDecimalPlaces(6);

/** A usable rate stored on the voucher itself: positive and not the column default 1. */
export function ownRate(row: LegacyRow): Decimal | null {
  const rate = toMoney(row.exchange_rate ?? 0).toDecimalPlaces(10);
  // Factory currencies are never pegged 1:1 to USD; a stored 1 is the
  // column default, i.e. a rate nobody set.
  return rate.gt(0) && !rate.eq(1) ? rate : null;
}

/**
 * The rate the repair uses for a voucher with no usable rate of its own
 * (wave 17 C, owner decision 4): a rate dated exactly on the voucher date,
 * manual or recorded auto (manual first), beats an older manual rate, since it
 * is the market rate of that day; otherwise the confirmed rate on or before
 * the date as before (findFactoryFxRateOnOrBefore: the latest manual rate,
 * else the latest recorded auto rate). A rate dated after the voucher is never
 * used.
 */
async function repairRateFor(
  executor: Executor,
  companyId: number,
  currency: string,
  voucherDate: string
): Promise<FactoryFxRateOnDate | null> {
  for (const source of ["manual", "auto"] as const) {
    const exact = await storedFactoryFxRateOnOrBefore(executor, companyId, currency, voucherDate, source);
    if (exact && exact.effectiveDate === voucherDate) return exact;
  }
  return findFactoryFxRateOnOrBefore(executor, companyId, currency, voucherDate);
}

/**
 * The dated factory rate for every (currency, voucher date) whose voucher has
 * no usable rate of its own, read with the plan's executor.
 */
export async function datedRatesFor(
  executor: Executor,
  companyId: number,
  rows: LegacyRow[],
  useFixedHistoricalRates: boolean
): Promise<Map<string, FactoryFxRateOnDate | null>> {
  const rates = new Map<string, FactoryFxRateOnDate | null>();
  for (const row of rows) {
    if (ownRate(row) || approvedHistoricalRate(row.currency, useFixedHistoricalRates)) continue;
    const key = `${row.currency}|${row.voucher_date}`;
    if (rates.has(key)) continue;
    rates.set(key, await repairRateFor(executor, companyId, row.currency, row.voucher_date));
  }
  return rates;
}

export function planHashOf(lines: LegacyLinePlan[], useFixedHistoricalRates: boolean): string {
  const changes = lines
    .filter((line) => !line.skipReason)
    .map((line) => [line.entryId, line.side, line.rate, line.rateSource, line.transactionAmount, line.baseAmount]);
  return createHash("sha256").update(JSON.stringify({ useFixedHistoricalRates, changes })).digest("hex");
}

export interface ApplyFactoryFxRepairOptions {
  /** Who applies it; the audit row is written in the apply transaction. */
  actor?: AuditActor & { userId: string | number };
  /** The reviewed plan's hash (required): the apply refuses a plan that no longer matches it. */
  expectedPlanHash: string;
  /** Explicit operator approval to apply EUR 1.18 / AUD 0.75 to unresolved history. */
  useFixedHistoricalRates?: boolean;
}
