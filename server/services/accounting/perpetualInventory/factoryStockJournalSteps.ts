// Extracted from ./factoryStockJournal.ts
import { sql } from "drizzle-orm";

import type { DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { isPerpetualInventoryActive } from "./cutover";
import { factoryStockValuation } from "./factoryValuation";
import {
  claimFactoryStockEventsTx,
  FACTORY_STOCK_EVENT_ACCOUNT,
  FACTORY_STOCK_EVENT_KINDS,
} from "../../factory/factoryStockValueEvents";
import {
  isSupplierPartnerCompany,
  ledgerBalancesByCode,
  postLinkedJournalTx,
  removeLinkedJournalTx,
  systemAccountIdsTx,
  type LinkedJournalLine,
} from "./linkedJournal";
import { EXPLAINED_NARRATION, factoryStockJournalNumber, STOCK_ACCOUNTS } from "./factoryStockJournalHelpers";
import type { FactoryStockJournalResult } from "./factoryStockJournalTypes";
import { defined } from "@shared/defined";

/** The lock, the removal of today's earlier journal, the skips and the stock accounts' movements. */
export async function syncFactoryStockJournalStep1(tx: DbTransaction, companyId: number, date: string) {
  const empty = { accounts: [], received: "0.00", variance: "0.00", explained: {}, unvalued: 0 };
  // One run per company at a time.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('gl_factory_stock_journal'), ${companyId})`);
  const number = factoryStockJournalNumber(companyId, date);
  await removeLinkedJournalTx(tx, companyId, number);
  if (!(await isPerpetualInventoryActive(tx, companyId, date))) {
    return {
      done: true as const,
      value: { companyId, date, voucherId: null, skipped: "not-active" as const, ...empty },
    };
  }
  if (await isSupplierPartnerCompany(tx, companyId)) {
    return {
      done: true as const,
      value: { companyId, date, voucherId: null, skipped: "supplier-partner" as const, ...empty },
    };
  }

  const valuation = await factoryStockValuation(tx, companyId);
  const held = await ledgerBalancesByCode(
    tx,
    companyId,
    STOCK_ACCOUNTS.map((account) => account.code),
    date
  );
  const accountIds = await systemAccountIdsTx(tx, companyId, [
    ...STOCK_ACCOUNTS.map((account) => account.code),
    "PRODUCTION_VARIANCE",
    ...FACTORY_STOCK_EVENT_KINDS.map((kind) => FACTORY_STOCK_EVENT_ACCOUNT[kind]),
  ]);
  const zero = new MoneyDecimal(0);
  const accounts = STOCK_ACCOUNTS.map((account) => {
    const target = valuation[account.valuation];
    const ledgerBalance = held.get(account.code) ?? zero;
    return { code: account.code, target, ledgerBalance, amount: target.minus(ledgerBalance).toDecimalPlaces(2) };
  });
  return { done: false as const, number, valuation, accountIds, zero, accounts };
}

type FactoryStockJournalStep1State = Omit<
  Extract<Awaited<ReturnType<typeof syncFactoryStockJournalStep1>>, { done: false }>,
  "done"
>;

/** The tagged changes, the variance, the journal and the run's result. */
export async function syncFactoryStockJournalStep2(
  tx: DbTransaction,
  companyId: number,
  date: string,
  state: FactoryStockJournalStep1State & { receiptLines: LinkedJournalLine[] }
): Promise<FactoryStockJournalResult> {
  const { number, valuation, accountIds, zero, accounts, receiptLines } = state;
  const received = receiptLines.reduce((sum, line) => sum.plus(line.credit).minus(line.debit), new MoneyDecimal(0));

  // Debits less credits must be zero: the variance closes the journal. A
  // tagged change of the stock value (a write-off is negative) is the opposite
  // entry on its own account: a write-off of 100 debits Waste and Write-off 100.
  const moved = accounts.reduce((sum, account) => sum.plus(account.amount), new MoneyDecimal(0));
  const events = await claimFactoryStockEventsTx(tx, companyId, date);
  const explainedLines = FACTORY_STOCK_EVENT_KINDS.map((kind) => ({
    code: FACTORY_STOCK_EVENT_ACCOUNT[kind],
    amount: (events.get(kind) ?? zero).negated().toDecimalPlaces(2),
  }));
  const explained = explainedLines.reduce((sum, line) => sum.plus(line.amount), new MoneyDecimal(0));
  const variance = received.minus(moved).minus(explained);

  const lines: LinkedJournalLine[] = [
    ...accounts.map((account) => ({
      ledgerAccountId: defined(accountIds.get(account.code), `${account.code} system account`),
      debit: account.amount.isPositive() ? account.amount : zero,
      credit: account.amount.isNegative() ? account.amount.negated() : zero,
      narration: "Factory stock at its costing value",
    })),
    ...receiptLines,
    ...explainedLines.map((line) => ({
      ledgerAccountId: defined(accountIds.get(line.code), `${line.code} system account`),
      debit: line.amount.isPositive() ? line.amount : zero,
      credit: line.amount.isNegative() ? line.amount.negated() : zero,
      narration: EXPLAINED_NARRATION[line.code],
    })),
    {
      ledgerAccountId: defined(accountIds.get("PRODUCTION_VARIANCE"), "PRODUCTION_VARIANCE system account"),
      debit: variance.isPositive() ? variance : zero,
      credit: variance.isNegative() ? variance.negated() : zero,
      narration: "Production variance: mixing and pressing differences not explained by a tagged change",
    },
  ];
  const voucherId = await postLinkedJournalTx(tx, {
    companyId,
    voucherNumber: number,
    voucherDate: date,
    description: ["Factory stock", date].join(" "),
    identity: { sourceType: "perpetual-factory-stock", sourceId: `${companyId}:${date}` },
    lines,
  });
  return {
    companyId,
    date,
    voucherId,
    ...(voucherId === null ? { skipped: "nothing-to-post" as const } : {}),
    accounts: accounts.map((account) => ({
      accountCode: account.code,
      target: account.target.toFixed(2),
      ledgerBalance: account.ledgerBalance.toFixed(2),
      amount: account.amount.toFixed(2),
    })),
    received: received.toFixed(2),
    variance: variance.toFixed(2),
    explained: Object.fromEntries(explainedLines.map((line) => [line.code, line.amount.toFixed(2)])),
    unvalued: valuation.unvalued.length,
  };
}
