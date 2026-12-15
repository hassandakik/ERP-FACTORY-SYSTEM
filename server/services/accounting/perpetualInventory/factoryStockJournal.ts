/**
 * The daily factory stock journal (wave 8.4).
 *
 * The factory chain (raw material → mixes → bales) changes through some sixty
 * writers, several outside a transaction, and through cost recalculations that
 * rewrite raw, mix and bale costs together. Rather than a journal per writer,
 * the owner chose one derived journal per company per day,
 * GL-FACTORY-STOCK-{company}-{date}, that moves the three factory stock
 * accounts to the value the factory costing holds (factoryStockValuation, the
 * valuation the opening journal uses):
 *
 *   Dr/Cr Factory Raw Material Stock  value now less what the ledger holds
 *   Dr/Cr Factory Work in Progress    value now less what the ledger holds
 *   Dr/Cr Factory Finished Goods      value now less what the ledger holds
 *                                     (invoices and factory POS sales already
 *                                     credited it with the bales they sold)
 *      Cr Factory Goods in Transit   a receipt of a container the opening
 *                                     carried in transit, up to that amount
 *      Cr the container's expense accounts   the rest of the raw material
 *                                     received and not yet credited (factory
 *                                     container receipts, USD value; back-dated,
 *                                     edited and deleted receipts on the day
 *                                     of the change, wave 17 B), spread over
 *                                     what the container's FACTORY- vouchers
 *                                     expensed, or Factory Import Cost
 *      Dr/Cr Factory Waste and Write-off       the value changes writers tagged
 *      Dr/Cr Factory Stock Revaluation         by source since the previous
 *      Dr/Cr Factory Material Price Variance   journal (wave 11,
 *                                     services/factory/factoryStockValueEvents.ts):
 *                                     waste and removals, cost cascades and
 *                                     container cost recalculations, a mix's
 *                                     supplier rate against the landed cost
 *      Dr/Cr Production Variance      whatever is left: pressing and mixing
 *                                     yields and anything no writer tagged
 *
 * The valuation is the factory's state now, so the journal is posted for today
 * only, replaced whole when it is run again the same day, and never recomputed
 * for a past day. The scheduler runs it every evening for each company whose
 * cut-over is applied; Admins can run it on demand.
 */
import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";

import type { DatabaseOrTransaction, DbTransaction } from "../../../db";
import { db } from "../../../db";
import { isClosedPeriodError } from "../../../lib/closedPeriodError";
import { logger } from "../../../lib/logger";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { companyClosedThrough, isDateInClosedPeriod, runInCompanyPostingScope } from "../scheduledPostingScope";
import { systemAccountIdsTx, type LinkedJournalLine } from "./linkedJournal";
import {
  carriedFromOpeningPlan,
  clamp,
  factoryStockPeriodClosedResult,
  receiptCreditLines,
  warnFactoryStockJournalGuardRefused,
  warnFactoryStockJournalPeriodClosed,
} from "./factoryStockJournalHelpers";
import { syncFactoryStockJournalStep1, syncFactoryStockJournalStep2 } from "./factoryStockJournalSteps";
import type { FactoryStockJournalResult } from "./factoryStockJournalTypes";
import { defined } from "@shared/defined";

export { factoryStockJournalNumber } from "./factoryStockJournalHelpers";
export type { FactoryStockJournalResult } from "./factoryStockJournalTypes";

async function rows<T>(executor: DatabaseOrTransaction, query: ReturnType<typeof sql>): Promise<T[]> {
  return (await executor.execute(query)).rows as T[];
}

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/** What the daily journals credited for a container's receipts (wave 17 B evidence rows). */
export const FACTORY_RECEIPT_CREDIT_KIND = "RECEIPT";
const FACTORY_RECEIPT_CREDIT_SOURCE = "factory-receipt-credit";

/** The containers the applied opening plan carried as factory goods in transit, with the amount. */
export async function openingFactoryGoodsInTransitTx(
  executor: DatabaseOrTransaction,
  companyId: number
): Promise<Map<number, Decimal>> {
  const [row] = await rows<{ carried: unknown }>(
    executor,
    sql`SELECT opening_plan -> 'factoryGoodsInTransit' AS carried FROM gl_inventory_cutovers
         WHERE company_id = ${companyId}`
  );
  return carriedFromOpeningPlan(row);
}

/** What the journals of days on or before `through` credited per container (debit negative). */
async function creditedReceiptsTx(
  executor: DatabaseOrTransaction,
  companyId: number,
  through: string,
  inclusive: boolean
): Promise<Map<number, Decimal>> {
  const credited = await rows<{ container_id: string; amount: string }>(
    executor,
    sql`
      SELECT source_id AS container_id, SUM(amount)::text AS amount FROM factory_stock_value_events
       WHERE company_id = ${companyId} AND kind = ${FACTORY_RECEIPT_CREDIT_KIND}
         AND ${inclusive ? sql`journal_date <= ${through}::date` : sql`journal_date < ${through}::date`}
       GROUP BY source_id
    `
  );
  return new Map(credited.map((row) => [Number(row.container_id), toMoney(row.amount)]));
}

/**
 * What the ledger holds in Factory Goods in Transit for the containers the
 * opening carried, as of a date: the carried amounts less what the journals
 * up to that date cleared with their receipts (the reconciliation's expected
 * value).
 */
export async function factoryGoodsInTransitHeld(
  executor: DatabaseOrTransaction,
  companyId: number,
  asOf: string
): Promise<Decimal> {
  const carried = await openingFactoryGoodsInTransitTx(executor, companyId);
  if (carried.size === 0) return new MoneyDecimal(0);
  const credited = await creditedReceiptsTx(executor, companyId, asOf, true);
  let held: Decimal = new MoneyDecimal(0);
  for (const [containerId, amount] of carried) {
    held = held.plus(amount.minus(clamp(credited.get(containerId) ?? new MoneyDecimal(0), amount)));
  }
  return held.toDecimalPlaces(2);
}

/**
 * Credits for the raw material received (wave 17 B, re-audit item 8):
 * per container, what its receipts are worth now to the books after the
 * cut-over less what earlier days' journals already credited for it, so a
 * receipt entered back-dated, edited or deleted after its day's journal is
 * credited (or reversed) in today's journal, on the change date; a past day's
 * journal is never touched. A receipt counts when it is live and dated on or
 * before `through`, and either dated on or after the cut-over or recorded
 * after the cut-over was applied (the opening valued the others as raw stock);
 * a receipt the opening valued that is deleted after the apply counts
 * negatively (its stock left the valuation). Before: receipts were credited
 * by receipt_date in (previous journal, today], so a back-dated receipt was
 * never credited and an edit or delete never reversed.
 *
 * The credit of a container the opening carried as factory goods in transit
 * goes to Factory Goods in Transit up to what the opening carried (wave 17 B,
 * item 5), the rest is spread over the expense accounts its FACTORY- vouchers
 * debited (Factory Import Cost when they debited none). Each container's
 * credit is recorded (factory_stock_value_events, kind RECEIPT, dated and
 * claimed by this journal; replaced when the journal is run again the same
 * day) as the evidence of what was credited.
 */
async function receiptCreditsTx(tx: DbTransaction, companyId: number, through: string): Promise<LinkedJournalLine[]> {
  await tx.execute(sql`
    DELETE FROM factory_stock_value_events
     WHERE company_id = ${companyId} AND kind = ${FACTORY_RECEIPT_CREDIT_KIND} AND journal_date = ${through}::date
  `);
  const receipts = await rows<{ container_id: number; value: string }>(
    tx,
    sql`
      SELECT r.container_id,
             COALESCE(SUM(CASE
               WHEN r.deleted_at IS NULL AND r.receipt_date <= ${through}::date
                    AND (r.receipt_date >= cut.effective_from OR r.created_at > cut.applied_at)
                 THEN r.receipt_value_usd
               WHEN r.deleted_at IS NOT NULL AND r.deleted_at > cut.applied_at
                    AND r.receipt_date < cut.effective_from AND r.created_at <= cut.applied_at
                 THEN -r.receipt_value_usd
               ELSE 0 END), 0)::text AS value
        FROM factory_container_receipts r
        JOIN gl_inventory_cutovers cut ON cut.company_id = r.company_id
       WHERE r.company_id = ${companyId}
       GROUP BY r.container_id
       ORDER BY r.container_id
    `
  );
  const credited = await creditedReceiptsTx(tx, companyId, through, false);
  const carried = await openingFactoryGoodsInTransitTx(tx, companyId);
  const credits = new Map<number, Decimal>();
  const add = (accountId: number, amount: Decimal) =>
    credits.set(accountId, (credits.get(accountId) ?? new MoneyDecimal(0)).plus(amount));
  let importCostAccountId: number | null = null;
  let transitAccountId: number | null = null;
  for (const receipt of receipts) {
    const before = credited.get(receipt.container_id) ?? new MoneyDecimal(0);
    const value = toMoney(receipt.value).toDecimalPlaces(2).minus(before);
    if (value.isZero()) continue;
    await tx.execute(sql`
      INSERT INTO factory_stock_value_events (company_id, event_date, kind, amount, source_type, source_id, journal_date)
      VALUES (${companyId}, ${through}::date, ${FACTORY_RECEIPT_CREDIT_KIND}, ${value.toFixed(2)},
              ${FACTORY_RECEIPT_CREDIT_SOURCE}, ${String(receipt.container_id)}, ${through}::date)
    `);
    // Factory goods in transit the opening carried for the container, used in receipt order.
    const carriedAmount = carried.get(receipt.container_id);
    const transit = carriedAmount
      ? clamp(before.plus(value), carriedAmount).minus(clamp(before, carriedAmount))
      : new MoneyDecimal(0);
    if (!transit.isZero()) {
      transitAccountId ??= defined(
        (await systemAccountIdsTx(tx, companyId, ["FACTORY_GOODS_IN_TRANSIT"])).get("FACTORY_GOODS_IN_TRANSIT"),
        "FACTORY_GOODS_IN_TRANSIT system account"
      );
      add(transitAccountId, transit);
    }
    const rest = value.minus(transit);
    if (rest.isZero()) continue;
    const expensed = await rows<{ ledger_account_id: number; amount: string }>(
      tx,
      sql`
        SELECT ve.ledger_account_id, SUM(ve.debit_amount)::text AS amount
          FROM vouchers v
          JOIN voucher_entries ve ON ve.voucher_id = v.id
          JOIN ledger_accounts la ON la.id = ve.ledger_account_id AND la.company_id = ${companyId}
         WHERE v.company_id = ${companyId} AND v.deleted_at IS NULL AND COALESCE(v.optional, false) = false
           AND v.voucher_number ~ ${`^FACTORY-(IMPORT|COMM|FREIGHT|OC|POC)-${receipt.container_id}(-|$)`}
           AND ve.debit_amount > 0 AND la.account_type ILIKE '%expense%'
         GROUP BY ve.ledger_account_id
         ORDER BY ve.ledger_account_id
      `
    );
    const total = expensed.reduce((sum, row) => sum.plus(toMoney(row.amount)), new MoneyDecimal(0));
    if (!total.gt(0)) {
      importCostAccountId ??= defined(
        (await systemAccountIdsTx(tx, companyId, ["FACTORY_IMPORT_COST"])).get("FACTORY_IMPORT_COST"),
        "FACTORY_IMPORT_COST system account"
      );
      add(importCostAccountId, rest);
      continue;
    }
    // Spread by share; the last account takes the rounding remainder.
    let allocated: Decimal = new MoneyDecimal(0);
    expensed.forEach((row, index) => {
      const share =
        index === expensed.length - 1
          ? rest.minus(allocated)
          : rest.times(toMoney(row.amount)).dividedBy(total).toDecimalPlaces(2);
      allocated = allocated.plus(share);
      add(row.ledger_account_id, share);
    });
  }
  return receiptCreditLines(credits, transitAccountId);
}

/** Posts (replacing today's earlier one) the factory stock journal of a company. */
export async function syncFactoryStockJournalTx(
  tx: DbTransaction,
  companyId: number,
  date: string = todayUtc()
): Promise<FactoryStockJournalResult> {
  const step1 = await syncFactoryStockJournalStep1(tx, companyId, date);
  if (step1.done) return step1.value;
  const { number, valuation, accountIds, zero, accounts } = step1;

  const receiptLines = await receiptCreditsTx(tx, companyId, date);
  return syncFactoryStockJournalStep2(tx, companyId, date, {
    number,
    valuation,
    accountIds,
    zero,
    accounts,
    receiptLines,
  });
}

/**
 * The evening run: today's journal for every company whose cut-over is applied.
 * The companies are listed from the scheduler's scope; each company's journal
 * posts in that company's tenant scope (wave 18 A), so the closed-period guard
 * and the opening lock apply. A date in a closed period is skipped and
 * reported (`period-closed`), never forced.
 */
export async function runFactoryStockJournals(date: string = todayUtc()): Promise<FactoryStockJournalResult[]> {
  const companies = await rows<{ company_id: number }>(
    db,
    sql`SELECT company_id FROM gl_inventory_cutovers WHERE effective_from <= ${date}::date ORDER BY company_id`
  );
  const results: FactoryStockJournalResult[] = [];
  const periodClosed = (companyId: number, closedThrough: string | null): FactoryStockJournalResult =>
    factoryStockPeriodClosedResult(companyId, date, closedThrough);
  for (const { company_id } of companies) {
    try {
      const result = await runInCompanyPostingScope(company_id, () =>
        db.transaction(async (tx) => {
          const closedThrough = await companyClosedThrough(company_id, tx);
          if (isDateInClosedPeriod(closedThrough, date)) return periodClosed(company_id, closedThrough);
          return syncFactoryStockJournalTx(tx, company_id, date);
        })
      );
      if (result.skipped === "period-closed")
        warnFactoryStockJournalPeriodClosed(company_id, date, result.closedThrough);
      results.push(result);
    } catch (error: unknown) {
      if (isClosedPeriodError(error)) {
        results.push(periodClosed(company_id, null));
        warnFactoryStockJournalGuardRefused(company_id, date);
        continue;
      }
      logger.error("Factory stock journal failed", { module: "perpetual-inventory", companyId: company_id, error });
    }
  }
  return results;
}
