// Extracted from ./factoryStockJournal.ts
import type Decimal from "decimal.js";

import { logger } from "../../../lib/logger";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import type { LinkedJournalLine } from "./linkedJournal";
import type { FactoryStockJournalResult } from "./factoryStockJournalTypes";

export const factoryStockJournalNumber = (companyId: number, date: string) => `GL-FACTORY-STOCK-${companyId}-${date}`;

export const STOCK_ACCOUNTS = [
  { code: "FACTORY_RAW_MATERIAL_STOCK", valuation: "raw" },
  { code: "FACTORY_WIP", valuation: "wip" },
  { code: "FACTORY_FINISHED_GOODS", valuation: "finished" },
] as const;

export const EXPLAINED_NARRATION: Record<string, string> = {
  FACTORY_WASTE_WRITE_OFF: "Factory stock written off: waste, removed and deleted bales",
  FACTORY_REVALUATION: "Factory stock revalued: container cost recalculations and cost cascades",
  FACTORY_MATERIAL_PRICE_VARIANCE: "Material price variance: mixes at the supplier rate against the landed cost",
};

/** The opening plan's factory goods in transit, by container. */
export function carriedFromOpeningPlan(row: { carried: unknown } | undefined): Map<number, Decimal> {
  const carried = new Map<number, Decimal>();
  if (!row || !Array.isArray(row.carried)) return carried;
  for (const entry of row.carried as Array<{ containerId: number; amount: string }>) {
    carried.set(Number(entry.containerId), toMoney(entry.amount));
  }
  return carried;
}

export const clamp = (value: Decimal, max: Decimal): Decimal =>
  value.isNegative() ? new MoneyDecimal(0) : value.gt(max) ? max : value;

/** The journal lines of the per-account receipt credits (debit when the credit is negative). */
export function receiptCreditLines(
  credits: Map<number, Decimal>,
  transitAccountId: number | null
): LinkedJournalLine[] {
  const zero = new MoneyDecimal(0);
  return [...credits.entries()]
    .filter(([, amount]) => !amount.isZero())
    .map(([ledgerAccountId, amount]) => ({
      ledgerAccountId,
      debit: amount.isNegative() ? amount.negated() : zero,
      credit: amount.isNegative() ? zero : amount,
      narration:
        ledgerAccountId === transitAccountId
          ? "Factory goods in transit at the cut-over, received"
          : amount.isNegative()
            ? "Raw material receipt reversed: its capitalised cost back to expense"
            : "Raw material received, capitalised from its expensed cost",
    }));
}

/** The result of a company whose run date is in a closed period. */
export const factoryStockPeriodClosedResult = (
  companyId: number,
  date: string,
  closedThrough: string | null
): FactoryStockJournalResult => ({
  companyId,
  date,
  voucherId: null,
  skipped: "period-closed",
  closedThrough,
  accounts: [],
  received: "0.00",
  variance: "0.00",
  explained: {},
  unvalued: 0,
});

export function warnFactoryStockJournalPeriodClosed(
  companyId: number,
  date: string,
  closedThrough: string | null | undefined
): void {
  logger.warn("Factory stock journal skipped: date in a closed period", {
    module: "perpetual-inventory",
    companyId,
    date,
    closedThrough,
  });
}

export function warnFactoryStockJournalGuardRefused(companyId: number, date: string): void {
  logger.warn("Factory stock journal skipped: the closed-period guard refused it", {
    module: "perpetual-inventory",
    companyId,
    date,
  });
}
