/**
 * Legacy factory foreign-currency lines (2026-10 accounting audit, wave 6).
 *
 * Factory vouchers in EUR, AUD and other non-USD currencies were posted with
 * the native amount in debit_amount/credit_amount (the USD base columns) and no
 * dual-currency fields, except their own-account legs, which carried USD. The
 * writers now post every leg normalized. This repairs the existing lines so the
 * ledger's USD columns hold USD:
 *
 *   - a line is classified from its own voucher: an amount equal to the
 *     voucher total is native; an amount equal to the total at the voucher's
 *     rate (rounded to cents) is already USD. Anything else, an amount matching
 *     both, a rate that was never set (0 or 1) or a voucher in a closed period
 *     is reported and left alone, and so is every other line of that voucher,
 *     so no voucher is ever half-converted;
 *   - the conversion uses the voucher's own stored rate (USD per unit, as the
 *     factory writers store it), never a current rate. A voucher whose own
 *     rate was never set is rated, per line, at the factory's confirmed rate
 *     for its currency ON OR BEFORE the voucher date (wave 14, owner decision
 *     1; wave 17 C, owner decision 4, repairRateFor: a rate dated exactly on
 *     the voucher date, manual or auto, first; else the latest manual rate on
 *     or before it, else the latest recorded auto rate; never a rate dated
 *     after the voucher). Such a line is only
 *     repaired when it holds the native amount (the voucher total): with an
 *     unset rate the writers stored native amounts on every leg. Each line
 *     shows its rate and the rate's source ("line", "dated-manual",
 *     "dated-auto"); a line with no rate at all stays listed and untouched;
 *   - the plan is read-only and carries a hash of what it would change;
 *     applying it requires an explicit confirmation and the reviewed hash
 *     (wave 17 C: required, 400 without it), refuses a plan that no longer
 *     matches it (for example after a rate was added), re-derives the plan inside the
 *     transaction, changes only lines that are still legacy, and writes its
 *     audit in that transaction. The voucher-entry currency trigger validates
 *     every converted line, and the closed-period guard is not bypassed.
 *
 * Factory supplier balances are not affected: they are computed from the
 * container, charge and payment tables, and their voucher-payment readers
 * exclude FACTORY-PAY vouchers. What changes is the USD figure of these lines
 * in the general ledger (expense, payable and cash accounts, trial balance).
 */

import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";

import { db } from "../../../db";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { writeAuditEvent } from "../../audit";
import { type FactoryFxRateOnDate } from "../factoryFxRateOnDate";
import {
  FACTORY_APPROVED_HISTORICAL_RATES,
  approvedHistoricalRate,
  FactoryFxRepairPlanChangedError,
  FactoryFxRepairPlanHashRequiredError,
  loadLegacyRows,
  targetOf,
  cents,
  base6,
  ownRate,
  datedRatesFor,
  planHashOf,
  type Executor,
  type LegacyLinePlan,
  type LegacyRateSource,
  type LegacyRepairPlan,
  type LegacyRow,
  type ApplyFactoryFxRepairOptions,
} from "./factoryFxLegacyRepairHelpers";
export {
  FACTORY_APPROVED_HISTORICAL_RATES,
  FactoryFxRepairPlanChangedError,
  FactoryFxRepairPlanHashRequiredError,
  type LegacyLineKind,
  type LegacyRateSource,
  type LegacySkipReason,
  type LegacyLinePlan,
  type LegacyRepairPlan,
  type ApplyFactoryFxRepairOptions,
} from "./factoryFxLegacyRepairHelpers";

function datedRateSource(datedRate: Decimal | null, dated: FactoryFxRateOnDate | null): LegacyRateSource | null {
  if (!datedRate || !dated) return null;
  return dated.source === "manual" ? "dated-manual" : "dated-auto";
}

function classify(row: LegacyRow, dated: FactoryFxRateOnDate | null, useFixedHistoricalRates: boolean): LegacyLinePlan {
  const debit = toMoney(row.debit_amount ?? 0);
  const credit = toMoney(row.credit_amount ?? 0);
  const side: "debit" | "credit" = debit.gt(0) ? "debit" : "credit";
  const amount = side === "debit" ? debit : credit;
  const own = ownRate(row);
  const fixedRate = approvedHistoricalRate(row.currency, useFixedHistoricalRates);
  const { rate, datedRate, total } = resolveRates(fixedRate, own, dated, row);
  const plan: LegacyLinePlan = {
    entryId: row.id,
    voucherId: row.voucher_id,
    voucherNumber: row.voucher_number,
    voucherDate: row.voucher_date,
    currency: row.currency,
    rate: rate.toFixed(10),
    rateSource: fixedRate ? "approved-fixed" : own ? "line" : datedRateSource(datedRate, dated),
    rateEffectiveDate: datedRate && dated ? dated.effectiveDate : null,
    target: targetOf(row),
    side,
    storedAmount: amount.toFixed(2),
    kind: null,
    skipReason: null,
    transactionAmount: null,
    baseAmount: null,
    newStoredAmount: null,
    usdChange: null,
  };
  if (!fixedRate && !own && !datedRate) return { ...plan, skipReason: "RATE_NOT_SET" };
  if (row.period_closed) return { ...plan, skipReason: "PERIOD_CLOSED" };

  const isNative = amount.eq(total);
  // With no rate of its own, a writer stored the native amount on every leg
  // (an own-account leg's "USD" was native × 1), so only the native shape is
  // recognised at a dated rate.
  // Recognition uses the original recorded voucher rate, even if the
  // approved historical repair substitutes a different USD conversion rate.
  // This avoids double converting lines that were already stored in USD.
  const isUsd = own ? amount.eq(cents(total.times(own))) : false;
  if (isNative && isUsd) return { ...plan, skipReason: "AMOUNT_AMBIGUOUS" };
  if (!isNative && !isUsd) return { ...plan, skipReason: "AMOUNT_NOT_RECOGNISED" };

  const native = isNative ? amount : total;
  const base = base6(native.toDecimalPlaces(6).times(rate));
  const newStored = cents(base);
  const signed = (value: Decimal) => (side === "debit" ? value : value.negated());
  return {
    ...plan,
    kind: isNative ? "native" : "usd",
    transactionAmount: native.toDecimalPlaces(6).toFixed(6),
    baseAmount: base.toFixed(6),
    newStoredAmount: newStored.toFixed(2),
    usdChange: signed(newStored.minus(amount)).toFixed(2),
  };
}

function buildPlan(
  companyId: number,
  rows: LegacyRow[],
  datedRates: Map<string, FactoryFxRateOnDate | null>,
  useFixedHistoricalRates: boolean
): LegacyRepairPlan {
  const classified = rows.map((row) =>
    classify(row, datedRates.get(`${row.currency}|${row.voucher_date}`) ?? null, useFixedHistoricalRates)
  );
  // A voucher is repaired whole or not at all.
  const blockedVouchers = new Set(classified.filter((line) => line.skipReason).map((line) => line.voucherId));
  const lines = classified.map((line): LegacyLinePlan =>
    !line.skipReason && blockedVouchers.has(line.voucherId)
      ? {
          ...line,
          kind: null,
          skipReason: "OTHER_LINE_NOT_REPAIRABLE",
          transactionAmount: null,
          baseAmount: null,
          newStoredAmount: null,
          usdChange: null,
        }
      : line
  );
  const skippedByReason: Record<string, number> = {};
  const usdChange = new Map<string, Decimal>();
  for (const line of lines) {
    if (line.skipReason) {
      skippedByReason[line.skipReason] = (skippedByReason[line.skipReason] ?? 0) + 1;
    } else if (line.usdChange) {
      usdChange.set(line.target, (usdChange.get(line.target) ?? new MoneyDecimal(0)).plus(line.usdChange));
    }
  }
  const repairable = lines.filter((line) => !line.skipReason);
  return {
    companyId,
    legacyLines: lines.length,
    repairableLines: repairable.length,
    repairableVouchers: new Set(repairable.map((line) => line.voucherId)).size,
    skippedLines: lines.length - repairable.length,
    skippedByReason,
    usdChangeByTarget: Object.fromEntries(
      [...usdChange.entries()].filter(([, value]) => !value.isZero()).map(([key, value]) => [key, value.toFixed(2)])
    ),
    datedRateLines: repairable.filter((line) => line.rateSource === "dated-manual" || line.rateSource === "dated-auto")
      .length,
    fixedRatesUsed: useFixedHistoricalRates ? { ...FACTORY_APPROVED_HISTORICAL_RATES } : null,
    fixedRateLines: repairable.filter((line) => line.rateSource === "approved-fixed").length,
    planHash: planHashOf(lines, useFixedHistoricalRates),
    lines,
  };
}

async function derivePlan(
  executor: Executor,
  companyId: number,
  lock: boolean,
  useFixedHistoricalRates = false
): Promise<LegacyRepairPlan> {
  const rows = await loadLegacyRows(executor, companyId, lock);
  return buildPlan(
    companyId,
    rows,
    await datedRatesFor(executor, companyId, rows, useFixedHistoricalRates),
    useFixedHistoricalRates
  );
}

/** Read-only: what the repair would do for one company. */
export async function planFactoryFxLegacyRepair(
  companyId: number,
  executor: Executor = db,
  useFixedHistoricalRates = false
): Promise<LegacyRepairPlan> {
  return derivePlan(executor, companyId, false, useFixedHistoricalRates);
}

/**
 * Converts the repairable lines in one transaction, from a plan re-derived
 * under row locks, and audits them in that transaction. Returns that plan.
 */
export async function applyFactoryFxLegacyRepair(
  companyId: number,
  options: ApplyFactoryFxRepairOptions
): Promise<LegacyRepairPlan> {
  if (!options?.expectedPlanHash) throw new FactoryFxRepairPlanHashRequiredError();
  return db.transaction(async (tx) => {
    const plan = await derivePlan(tx, companyId, true, options.useFixedHistoricalRates === true);
    if (options.expectedPlanHash !== plan.planHash) {
      throw new FactoryFxRepairPlanChangedError();
    }
    const repaired = plan.lines.filter((line) => !line.skipReason && line.transactionAmount && line.baseAmount);
    for (const line of repaired) {
      const debit = line.side === "debit";
      const updated = await tx.execute(sql`
        UPDATE voucher_entries
           SET transaction_currency = ${line.currency},
               transaction_debit_amount = ${debit ? line.transactionAmount : "0"},
               transaction_credit_amount = ${debit ? "0" : line.transactionAmount},
               base_debit_amount = ${debit ? line.baseAmount : "0"},
               base_credit_amount = ${debit ? "0" : line.baseAmount},
               historical_exchange_rate = ${line.rate},
               rate_convention = 'BASE_PER_TRANSACTION',
               debit_amount = ${debit ? line.baseAmount : "0"},
               credit_amount = ${debit ? "0" : line.baseAmount}
         WHERE id = ${line.entryId} AND transaction_currency IS NULL
      `);
      if (updated.rowCount !== 1) throw new Error("A legacy line changed during the repair; nothing was applied");
    }
    if (options.actor && repaired.length > 0) {
      await writeAuditEvent(
        {
          ...options.actor,
          companyId,
          action: "update",
          tableName: "voucher_entries",
          recordIdentifier: "factory-fx-legacy-repair",
          changes: {
            lines: {
              old: repaired.map((line) => ({ id: line.entryId, amount: line.storedAmount })),
              new: repaired.map((line) => ({
                id: line.entryId,
                amount: line.newStoredAmount,
                native: `${line.currency} ${line.transactionAmount}`,
                rate: line.rate,
                rateSource: line.rateSource,
                rateEffectiveDate: line.rateEffectiveDate,
              })),
            },
            // writeAuditEvent keeps `metadata` only without `changes`, so these are change fields.
            planHash: { new: plan.planHash },
            fixedRatesUsed: { new: plan.fixedRatesUsed },
            usdChangeByTarget: { new: plan.usdChangeByTarget },
          },
        },
        tx
      );
    }
    return plan;
  });
}

function resolveRates(
  fixedRate: Decimal | null,
  own: Decimal | null,
  dated: FactoryFxRateOnDate | null,
  row: LegacyRow
) {
  const datedRate =
    !fixedRate && !own && dated && toMoney(dated.rate).gt(0) ? toMoney(dated.rate).toDecimalPlaces(10) : null;
  const rate = fixedRate ?? own ?? datedRate ?? toMoney(row.exchange_rate ?? 0).toDecimalPlaces(10);
  const total = toMoney(row.total_amount ?? 0);
  return { rate, datedRate, total };
}
