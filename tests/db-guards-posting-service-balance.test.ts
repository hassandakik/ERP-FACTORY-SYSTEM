/**
 * Every posting service, against the real database: what it writes balances.
 *
 * The other db-guards suites attack the balance trigger directly in SQL. This
 * one drives each service that writes vouchers through its own entry point,
 * inside one transaction that is always rolled back, and then reads back what
 * landed in `vouchers` / `voucher_entries`:
 *
 *   - ledger (USD, 2 dp) debits equal ledger credits exactly: the columns
 *     every balance reader and the balance guard sum;
 *   - each line's ledger amount is its 6 dp base amount rounded to the cent
 *     (any remainder of per-line rounding is on a ROUNDING line, never lost);
 *   - for a single-currency voucher, transaction debits equal transaction
 *     credits;
 *   - the header total is the balanced total (USD vouchers);
 *   - the deferred balance guard, run now (SET CONSTRAINTS ALL IMMEDIATE),
 *     accepts every voucher the service wrote, i.e. the commit would succeed.
 *
 * Each service is also given an unbalanced (or one-sided) request and must
 * refuse it before a voucher row is written.
 */
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db, type DbTransaction } from "../server/db";
import { resultRows } from "../server/lib/queryResult";
import { postBalancedVoucherTx } from "../server/services/accounting/centralPostingEngine";
import { buildCompanyTransferPostingRequest } from "../server/services/accounting/companyTransferPosting";
import { buildContainerSalePostingRequest } from "../server/services/accounting/containerSalePosting";
import { createDatabasePostingDependencies } from "../server/services/accounting/database-posting-dependencies/databasePostingDependencies";
import { createDatabaseVoucherReversalLoader } from "../server/services/accounting/databaseVoucherReversalLoader";
import {
  pairLines,
  postErpVoucherTx,
  postManualVoucherTx,
} from "../server/services/accounting/erp-voucher-posting/erpVoucherPosting";
import { buildGenericVoucherPostingRequest } from "../server/services/accounting/genericVoucherPosting";
import { postJournalVoucherTx } from "../server/services/accounting/journalVoucherPosting";
import { buildManualJournalPostingRequest } from "../server/services/accounting/manualJournalPosting";
import { postPaymentReceiptVoucherTx } from "../server/services/accounting/payment-receipt-voucher-posting/paymentReceiptVoucherPosting";
import { reverseVoucherExactlyTx } from "../server/services/accounting/voucherReversal";
import type { PostedVoucher } from "../server/services/accounting/account/accountingTypes";
import {
  postFactoryPartyLineVoucherTx,
  postFactoryVoucherTx,
} from "../server/services/factory/factory-voucher-posting/factoryVoucherPosting";
import { postRetailJournalTx } from "../server/services/retail/retail-sack-custody/retailLedgerPosting";

const DATE = "2026-03-10";
const actor = { userId: "balance-suite", username: "balance-suite", reason: "posting service balance test" };

class RolledBack extends Error {}

/** Runs `work` in a transaction that is always rolled back. */
async function inRolledBackTransaction(work: (tx: DbTransaction) => Promise<void>) {
  try {
    await db.transaction(async (tx) => {
      await work(tx as DbTransaction);
      throw new RolledBack();
    });
  } catch (error) {
    if (!(error instanceof RolledBack)) throw error;
    return;
  }
  throw new Error("the fixture transaction was not rolled back");
}

const rows = async (tx: DbTransaction, query: ReturnType<typeof sql>) => resultRows(await tx.execute(query));
const newId = async (tx: DbTransaction, query: ReturnType<typeof sql>) => Number((await rows(tx, query))[0].id);

let sequence = 0;
const unique = (prefix: string) => `${prefix}${process.pid}-${Date.now() % 1e7}-${++sequence}`;

interface Books {
  companyId: number;
  cash: number;
  receivable: number;
  income: number;
  expense: number;
  payable: number;
  bank: number;
  customer: number;
  employee: number;
}

/** A fresh company with leaf ledger accounts, a bank account, a customer and an employee. */
async function openBooks(tx: DbTransaction): Promise<Books> {
  const code = unique("PSB");
  const companyId = await newId(
    tx,
    sql`INSERT INTO companies (code, name) VALUES (${code}, ${"Posting balance " + code}) RETURNING id`
  );
  await tx.execute(sql`SELECT set_config('app.current_company_id', ${String(companyId)}, true)`);
  const ledger = (name: string, type: string) =>
    newId(
      tx,
      sql`INSERT INTO ledger_accounts (company_id, code, name, account_type)
          VALUES (${companyId}, ${unique(name.slice(0, 3).toUpperCase())}, ${name}, ${type}) RETURNING id`
    );
  return {
    companyId,
    cash: await ledger("Cash", "Asset"),
    receivable: await ledger("Receivable", "Asset"),
    income: await ledger("Income", "Income"),
    expense: await ledger("Expense", "Expense"),
    payable: await ledger("Payable", "Liability"),
    bank: await newId(
      tx,
      sql`INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number)
          VALUES (${companyId}, ${unique("BNK")}, 'Operating', 'Test Bank', ${unique("ACC")}) RETURNING id`
    ),
    customer: await newId(
      tx,
      sql`INSERT INTO customers (company_id, code, legal_name)
          VALUES (${companyId}, ${unique("CUS")}, 'Balance Customer') RETURNING id`
    ),
    employee: await newId(
      tx,
      sql`INSERT INTO employees (company_id, code, first_name, last_name, join_date)
          VALUES (${companyId}, ${unique("EMP")}, 'Balance', 'Employee', '2025-01-01') RETURNING id`
    ),
  };
}

interface VoucherTotals {
  id: number;
  currency: string;
  optional: boolean;
  totalAmount: string;
  lines: number;
  debit: string;
  credit: string;
  /** Lines whose 2 dp ledger amount is more than half a cent from their base amount. */
  misroundedLines: number;
  transactionCurrencies: string[];
  transactionDebit: string;
  transactionCredit: string;
}

async function voucherTotals(tx: DbTransaction, voucherId: number): Promise<VoucherTotals> {
  const [row] = await rows(
    tx,
    sql`SELECT v.id, v.currency, v.optional, v.total_amount::text AS total_amount,
               COUNT(e.id)::int AS lines,
               COALESCE(SUM(e.debit_amount), 0)::text AS debit,
               COALESCE(SUM(e.credit_amount), 0)::text AS credit,
               COUNT(e.id) FILTER (
                 WHERE ABS(e.debit_amount - COALESCE(e.base_debit_amount, e.debit_amount)) > 0.005
                    OR ABS(e.credit_amount - COALESCE(e.base_credit_amount, e.credit_amount)) > 0.005
               )::int AS misrounded_lines,
               ARRAY_REMOVE(ARRAY_AGG(DISTINCT e.transaction_currency), NULL) AS transaction_currencies,
               COALESCE(SUM(e.transaction_debit_amount), 0)::text AS transaction_debit,
               COALESCE(SUM(e.transaction_credit_amount), 0)::text AS transaction_credit
          FROM vouchers v
          LEFT JOIN voucher_entries e ON e.voucher_id = v.id
         WHERE v.id = ${voucherId}
         GROUP BY v.id`
  );
  expect(row, `voucher ${voucherId} was not written`).toBeDefined();
  return {
    id: Number(row.id),
    currency: String(row.currency ?? "USD"),
    optional: Boolean(row.optional),
    totalAmount: String(row.total_amount),
    lines: Number(row.lines),
    debit: String(row.debit),
    credit: String(row.credit),
    misroundedLines: Number(row.misrounded_lines),
    transactionCurrencies: (row.transaction_currencies as string[]) ?? [],
    transactionDebit: String(row.transaction_debit),
    transactionCredit: String(row.transaction_credit),
  };
}

const same = (a: Decimal.Value, b: Decimal.Value) => new Decimal(a).equals(new Decimal(b));

/**
 * The voucher as written balances in every column the ledger reads, and the
 * database's own deferred balance guard accepts it now.
 */
async function expectBalancedInDatabase(
  tx: DbTransaction,
  voucherId: number,
  options: { headerIsBaseTotal?: boolean } = {}
): Promise<VoucherTotals> {
  const totals = await voucherTotals(tx, voucherId);
  const label = `voucher ${voucherId} (${totals.currency})`;
  expect(totals.lines, `${label} has fewer than two lines`).toBeGreaterThanOrEqual(2);
  expect(new Decimal(totals.debit).gt(0), `${label} posts nothing`).toBe(true);
  expect(same(totals.debit, totals.credit), `${label} ledger: debits ${totals.debit} vs credits ${totals.credit}`).toBe(
    true
  );
  expect(totals.misroundedLines, `${label} has lines whose ledger amount is not their base amount`).toBe(0);
  if (totals.transactionCurrencies.length === 1) {
    // A rounding line is a base-only USD line, so it only counts when every
    // line is in the same transaction currency.
    expect(
      same(totals.transactionDebit, totals.transactionCredit),
      `${label} transaction: ${totals.transactionDebit} vs ${totals.transactionCredit}`
    ).toBe(true);
  }
  if (options.headerIsBaseTotal ?? totals.currency === "USD") {
    expect(same(totals.totalAmount, totals.debit), `${label} header ${totals.totalAmount}`).toBe(true);
  }
  await tx.execute(sql`SET CONSTRAINTS ALL IMMEDIATE`);
  await tx.execute(sql`SET CONSTRAINTS ALL DEFERRED`);
  return totals;
}

async function voucherCount(tx: DbTransaction, companyId: number): Promise<number> {
  const [row] = await rows(tx, sql`SELECT COUNT(*)::int AS n FROM vouchers WHERE company_id = ${companyId}`);
  return Number(row.n);
}

/** `work` must throw, and no voucher may be left behind for the company. */
async function expectRefusedBeforeWrite(
  tx: DbTransaction,
  companyId: number,
  work: () => Promise<unknown>,
  message: RegExp
) {
  const before = await voucherCount(tx, companyId);
  await tx.execute(sql`SAVEPOINT refused_posting`);
  let caught: unknown = null;
  try {
    await work();
  } catch (error) {
    caught = error;
  }
  expect(caught, "the service posted an unbalanced voucher").toBeInstanceOf(Error);
  expect((caught as Error).message).toMatch(message);
  // Count before the rollback: the rollback would also remove a voucher the
  // service wrote before throwing. A database error leaves the transaction
  // aborted, so the count cannot run; the database refused the write itself.
  let countAfterRefusal: number | null = null;
  try {
    countAfterRefusal = await voucherCount(tx, companyId);
  } catch (error) {
    expect(String((error as Error).message)).toMatch(/current transaction is aborted/);
  }
  await tx.execute(sql`ROLLBACK TO SAVEPOINT refused_posting`);
  if (countAfterRefusal !== null) {
    expect(countAfterRefusal, "the service wrote a voucher before refusing it").toBe(before);
  }
  expect(await voucherCount(tx, companyId)).toBe(before);
}

const engine = createDatabasePostingDependencies();

describe("central posting engine (postBalancedVoucherTx)", () => {
  it("writes a balanced multi-line voucher, and refuses an unbalanced one", async () => {
    await inRolledBackTransaction(async (tx) => {
      const books = await openBooks(tx);
      const posted = await postBalancedVoucherTx(
        tx,
        {
          voucher: { companyId: books.companyId, voucherType: "Journal", voucherDate: DATE, totalAmount: "300.00" },
          entries: [
            { ledgerAccountId: books.cash, debitAmount: "175.25", creditAmount: "0" },
            { bankAccountId: books.bank, debitAmount: "124.75", creditAmount: "0" },
            { ledgerAccountId: books.income, debitAmount: "0", creditAmount: "300.00" },
          ],
          source: { sourceType: "balance-suite", sourceId: "engine-1", idempotencyKey: "balance-suite:engine-1" },
          actor,
        },
        engine
      );
      const totals = await expectBalancedInDatabase(tx, posted.voucher.id);
      expect(same(totals.debit, "300")).toBe(true);

      await expectRefusedBeforeWrite(
        tx,
        books.companyId,
        () =>
          postBalancedVoucherTx(
            tx,
            {
              voucher: { companyId: books.companyId, voucherType: "Journal", voucherDate: DATE, totalAmount: "300.00" },
              entries: [
                { ledgerAccountId: books.cash, debitAmount: "300.00", creditAmount: "0" },
                { ledgerAccountId: books.income, debitAmount: "0", creditAmount: "299.00" },
              ],
              source: { sourceType: "balance-suite", sourceId: "engine-2", idempotencyKey: "balance-suite:engine-2" },
              actor,
            },
            engine
          ),
        /balance|unbalanced/i
      );
    });
  });
});

describe("ERP voucher posting (postErpVoucherTx / postManualVoucherTx)", () => {
  it("posts a USD pair and a CFA voucher whose per-line rounding lands on ROUNDING", async () => {
    await inRolledBackTransaction(async (tx) => {
      const books = await openBooks(tx);
      const usd = await postErpVoucherTx(tx, {
        companyId: books.companyId,
        voucherType: "Receipt",
        voucherDate: DATE,
        description: "rent received",
        lines: pairLines({ bankAccountId: books.bank }, { ledgerAccountId: books.income }, "1234.56", "rent"),
        source: { type: "balance-suite-erp", id: "usd" },
        actor,
      });
      await expectBalancedInDatabase(tx, usd.voucher.id);

      // 1000 CFA at 600 = 1.67; two credits of 500 CFA = 0.83 each: 0.01 remainder.
      const cfa = await postErpVoucherTx(tx, {
        companyId: books.companyId,
        voucherType: "Journal",
        voucherDate: DATE,
        currency: "CFA",
        exchangeRate: "600",
        lines: [
          {
            ledgerAccountId: books.expense,
            debit: "1.666667",
            transaction: { currency: "CFA", amount: "1000", rate: "600" },
          },
          {
            ledgerAccountId: books.cash,
            credit: "0.833333",
            transaction: { currency: "CFA", amount: "500", rate: "600" },
          },
          {
            ledgerAccountId: books.payable,
            credit: "0.833333",
            transaction: { currency: "CFA", amount: "500", rate: "600" },
          },
        ],
        source: { type: "balance-suite-erp", id: "cfa" },
        actor,
      });
      await expectBalancedInDatabase(tx, cfa.voucher.id, { headerIsBaseTotal: false });
      const rounding = await rows(
        tx,
        sql`SELECT e.debit_amount::text AS debit, e.credit_amount::text AS credit
              FROM voucher_entries e JOIN ledger_accounts a ON a.id = e.ledger_account_id
             WHERE e.voucher_id = ${cfa.voucher.id} AND a.code = 'ROUNDING'`
      );
      expect(rounding).toHaveLength(1);
      expect(same(String(rounding[0].credit), "0.01")).toBe(true);

      const manual = await postManualVoucherTx(tx, {
        companyId: books.companyId,
        voucherType: "Payment",
        voucherDate: DATE,
        optional: false,
        optionalTotalAmount: "0",
        entries: [
          {
            ledgerAccountId: books.expense,
            debitAmount: "80.10",
            creditAmount: "0",
            baseDebitAmount: "80.10",
            baseCreditAmount: "0",
          },
          {
            ledgerAccountId: books.cash,
            debitAmount: "0",
            creditAmount: "80.10",
            baseDebitAmount: "0",
            baseCreditAmount: "80.10",
          },
        ],
        source: { type: "balance-suite-erp", id: "manual" },
        actor,
      });
      await expectBalancedInDatabase(tx, manual.voucher.id);

      await expectRefusedBeforeWrite(
        tx,
        books.companyId,
        () =>
          postErpVoucherTx(tx, {
            companyId: books.companyId,
            voucherType: "Journal",
            voucherDate: DATE,
            lines: [
              { ledgerAccountId: books.expense, debit: "50" },
              { ledgerAccountId: books.cash, credit: "49.99" },
            ],
            source: { type: "balance-suite-erp", id: "unbalanced" },
            actor,
          }),
        /balance/i
      );
    });
  });
});

describe("journal voucher posting (postJournalVoucherTx)", () => {
  it("posts USD and CFA journals across account kinds, and refuses an unbalanced journal", async () => {
    await inRolledBackTransaction(async (tx) => {
      const books = await openBooks(tx);
      const base = {
        companyId: books.companyId,
        voucherDate: DATE,
        notes: "balance suite journal",
        optional: false,
        effectiveDate: null,
        sourceType: "balance-suite-journal",
        postingActor: actor,
        auditActor: { userId: actor.userId, username: actor.username },
      };
      const usd = await postJournalVoucherTx(tx, {
        ...base,
        currency: "USD",
        exchangeRate: null,
        sourceId: "usd",
        entries: [
          { type: "DR", accountType: "employee", accountId: books.employee, amount: "40.00" },
          { type: "DR", accountType: "ledger", accountId: books.expense, amount: "60.50" },
          { type: "CR", accountType: "bank", accountId: books.bank, amount: "100.50" },
        ],
      });
      await expectBalancedInDatabase(tx, usd.voucher.id);

      const cfa = await postJournalVoucherTx(tx, {
        ...base,
        currency: "CFA",
        exchangeRate: "655.957",
        sourceId: "cfa",
        entries: [
          { type: "DR", accountType: "ledger", accountId: books.expense, amount: "10000" },
          { type: "CR", accountType: "ledger", accountId: books.cash, amount: "3333" },
          { type: "CR", accountType: "ledger", accountId: books.payable, amount: "3333" },
          { type: "CR", accountType: "ledger", accountId: books.income, amount: "3334" },
        ],
      });
      await expectBalancedInDatabase(tx, cfa.voucher.id, { headerIsBaseTotal: false });

      await expectRefusedBeforeWrite(
        tx,
        books.companyId,
        () =>
          postJournalVoucherTx(tx, {
            ...base,
            currency: "USD",
            exchangeRate: null,
            sourceId: "unbalanced",
            entries: [
              { type: "DR", accountType: "ledger", accountId: books.expense, amount: "10.00" },
              { type: "CR", accountType: "ledger", accountId: books.cash, amount: "9.00" },
            ],
          }),
        /debits must equal total credits/
      );
    });
  });
});

describe("payment / receipt posting (postPaymentReceiptVoucherTx)", () => {
  it("posts a payment and a receipt whose payment-account line offsets the entries", async () => {
    await inRolledBackTransaction(async (tx) => {
      const books = await openBooks(tx);
      const base = {
        companyId: books.companyId,
        voucherDate: DATE,
        notes: "balance suite payment",
        optional: false,
        effectiveDate: null,
        actor: { userId: actor.userId, username: actor.username },
        reason: actor.reason,
      };
      const payment = await postPaymentReceiptVoucherTx(tx, {
        ...base,
        voucherType: "Payment",
        paymentAccountType: "bank",
        paymentAccountId: books.bank,
        currency: "USD",
        exchangeRate: null,
        sourceId: "payment",
        entries: [
          { accountType: "ledger", accountId: books.expense, amount: "70.25" },
          { accountType: "employee", accountId: books.employee, amount: "29.75" },
        ],
      });
      await expectBalancedInDatabase(tx, payment.voucher.id);

      const receipt = await postPaymentReceiptVoucherTx(tx, {
        ...base,
        voucherType: "Receipt",
        paymentAccountType: "ledger",
        paymentAccountId: books.cash,
        currency: "CFA",
        exchangeRate: "600",
        sourceId: "receipt",
        entries: [
          { accountType: "customer", accountId: books.customer, amount: "1000" },
          { accountType: "ledger", accountId: books.income, amount: "500" },
        ],
      });
      await expectBalancedInDatabase(tx, receipt.voucher.id, { headerIsBaseTotal: false });
    });
  });
});

describe("manual journal and generic voucher requests (through the engine)", () => {
  it("posts what the builders produce, and the builders refuse unbalanced input", async () => {
    await inRolledBackTransaction(async (tx) => {
      const books = await openBooks(tx);
      const manual = buildManualJournalPostingRequest({
        companyId: books.companyId,
        voucherDate: DATE,
        notes: "manual journal",
        clientRequestId: unique("mj"),
        actor,
        entries: [
          { type: "DR", accountType: "ledger", accountId: books.receivable, amount: "500" },
          { type: "CR", accountType: "ledger", accountId: books.income, amount: "450" },
          { type: "CR", accountType: "bank", accountId: books.bank, amount: "50" },
        ],
      });
      const posted = await postBalancedVoucherTx(tx, manual.request, engine);
      await expectBalancedInDatabase(tx, posted.voucher.id);

      expect(() =>
        buildManualJournalPostingRequest({
          companyId: books.companyId,
          voucherDate: DATE,
          clientRequestId: unique("mj"),
          entries: [
            { type: "DR", accountType: "ledger", accountId: books.receivable, amount: "500" },
            { type: "CR", accountType: "ledger", accountId: books.income, amount: "499.99" },
          ],
        })
      ).toThrow(/not balanced/);

      const generic = buildGenericVoucherPostingRequest({
        companyId: books.companyId,
        clientRequestId: unique("gv"),
        exchangeRate: null,
        actor,
        voucher: {
          voucherType: "Journal",
          voucherDate: DATE,
          description: "generic",
          totalAmount: "42.42",
          currency: "USD",
        },
        entries: [
          { ledgerAccountId: books.expense, debitAmount: "42.42", creditAmount: "0" },
          { ledgerAccountId: books.payable, debitAmount: "0", creditAmount: "42.42" },
        ],
      });
      const genericPosted = await postBalancedVoucherTx(tx, generic.request, engine);
      await expectBalancedInDatabase(tx, genericPosted.voucher.id);

      await expectRefusedBeforeWrite(
        tx,
        books.companyId,
        async () => {
          const unbalanced = buildGenericVoucherPostingRequest({
            companyId: books.companyId,
            clientRequestId: unique("gv"),
            exchangeRate: null,
            actor,
            voucher: { voucherType: "Journal", voucherDate: DATE, totalAmount: "42.42", currency: "USD" },
            entries: [
              { ledgerAccountId: books.expense, debitAmount: "42.42", creditAmount: "0" },
              { ledgerAccountId: books.payable, debitAmount: "0", creditAmount: "42.41" },
            ],
          });
          await postBalancedVoucherTx(tx, unbalanced.request, engine);
        },
        /balance/i
      );
    });
  });
});

describe("company transfer and container sale requests (through the engine)", () => {
  it("posts both transfer legs and a container sale, each balanced", async () => {
    await inRolledBackTransaction(async (tx) => {
      const books = await openBooks(tx);
      const clientRequestId = unique("tr");
      for (const sourceSide of ["from", "to"] as const) {
        const built = buildCompanyTransferPostingRequest({
          companyId: books.companyId,
          voucherNumber: unique("TR-"),
          voucherType: sourceSide === "from" ? "Payment" : "Receipt",
          voucherDate: DATE,
          description: "company transfer",
          amount: "987.65",
          debitLedgerAccountId: sourceSide === "from" ? books.receivable : books.cash,
          creditLedgerAccountId: sourceSide === "from" ? books.cash : books.payable,
          clientRequestId,
          sourceType: "inter-company-transfer",
          sourceSide,
          actor,
        });
        const posted = await postBalancedVoucherTx(tx, built.request, engine);
        await expectBalancedInDatabase(tx, posted.voucher.id);
      }

      const sale = buildContainerSalePostingRequest({
        companyId: books.companyId,
        containerId: 4242,
        voucherNumber: unique("CS-"),
        voucherDate: DATE,
        description: "container sale",
        totalAmount: "15000.10",
        customerLedgerAccountId: books.receivable,
        commissionAccountId: books.income,
        actor,
      });
      const salePosted = await postBalancedVoucherTx(tx, sale.request, engine);
      await expectBalancedInDatabase(tx, salePosted.voucher.id);
    });
  });
});

describe("factory voucher posting (postFactoryVoucherTx / postFactoryPartyLineVoucherTx)", () => {
  it("posts USD and document-currency factory vouchers balanced in base", async () => {
    await inRolledBackTransaction(async (tx) => {
      const books = await openBooks(tx);
      const usd = await postFactoryVoucherTx(tx, {
        companyId: books.companyId,
        voucherDate: DATE,
        description: "factory expense",
        source: { sourceType: "balance-suite-factory", sourceId: "usd" },
        lines: [
          { ledgerAccountId: books.expense, debit: "310.40" },
          { ledgerAccountId: books.cash, credit: "300.00" },
          { bankAccountId: books.bank, credit: "10.40" },
        ],
        actor,
      });
      await expectBalancedInDatabase(tx, usd.voucher.id);

      // 1 CFA = 0.0016 USD (factory convention: USD per unit).
      const cfa = await postFactoryVoucherTx(tx, {
        companyId: books.companyId,
        voucherDate: DATE,
        description: "factory CFA expense",
        currency: "CFA",
        fxRateToUsd: "0.0016",
        source: { sourceType: "balance-suite-factory", sourceId: "cfa" },
        lines: [
          { ledgerAccountId: books.expense, debit: "125000" },
          { ledgerAccountId: books.payable, credit: "125000" },
        ],
        actor,
      });
      await expectBalancedInDatabase(tx, cfa.voucher.id, { headerIsBaseTotal: false });

      const party = await postFactoryPartyLineVoucherTx(tx, {
        companyId: books.companyId,
        voucherDate: DATE,
        description: "factory party line",
        source: { sourceType: "balance-suite-factory", sourceId: "party" },
        lines: [
          { ledgerAccountId: books.receivable, customerId: books.customer, debit: "77.70" },
          { ledgerAccountId: books.income, credit: "77.70" },
        ],
        actor,
      });
      await expectBalancedInDatabase(tx, party.voucherId);

      await expectRefusedBeforeWrite(
        tx,
        books.companyId,
        () =>
          postFactoryPartyLineVoucherTx(tx, {
            companyId: books.companyId,
            voucherDate: DATE,
            description: "unbalanced party line",
            source: { sourceType: "balance-suite-factory", sourceId: "party-unbalanced" },
            lines: [
              { ledgerAccountId: books.receivable, debit: "77.70" },
              { ledgerAccountId: books.income, credit: "77.69" },
            ],
          }),
        /not balanced/
      );
      await expectRefusedBeforeWrite(
        tx,
        books.companyId,
        () =>
          postFactoryVoucherTx(tx, {
            companyId: books.companyId,
            voucherDate: DATE,
            description: "unbalanced",
            source: { sourceType: "balance-suite-factory", sourceId: "unbalanced" },
            lines: [
              { ledgerAccountId: books.expense, debit: "10" },
              { ledgerAccountId: books.cash, credit: "9" },
            ],
          }),
        /balance/i
      );
    });
  });
});

describe("retail journal posting (postRetailJournalTx)", () => {
  it("nets lines on the same target and posts a balanced journal, and refuses an unbalanced one", async () => {
    await inRolledBackTransaction(async (tx) => {
      const books = await openBooks(tx);
      const voucherId = await postRetailJournalTx(tx, {
        companyId: books.companyId,
        voucherNumber: unique("RT-"),
        sourceType: "balance-suite-retail",
        sourceId: "shift-1",
        description: "retail shift",
        voucherDate: DATE,
        reason: actor.reason,
        actor,
        lines: [
          { ledgerAccountId: books.cash, amount: new Decimal("60.333"), narration: "cash" },
          { ledgerAccountId: books.cash, amount: new Decimal("40"), narration: "cash" },
          { bankAccountId: books.bank, amount: new Decimal("19.67"), narration: "card" },
          { ledgerAccountId: books.income, amount: new Decimal("-120"), narration: "sales" },
        ],
      });
      expect(voucherId).not.toBeNull();
      await expectBalancedInDatabase(tx, Number(voucherId));

      await expectRefusedBeforeWrite(
        tx,
        books.companyId,
        () =>
          postRetailJournalTx(tx, {
            companyId: books.companyId,
            voucherNumber: unique("RT-"),
            sourceType: "balance-suite-retail",
            sourceId: "shift-2",
            description: "retail shift",
            voucherDate: DATE,
            reason: actor.reason,
            actor,
            lines: [
              { ledgerAccountId: books.cash, amount: new Decimal("100"), narration: "cash" },
              { ledgerAccountId: books.income, amount: new Decimal("-99.99"), narration: "sales" },
            ],
          }),
        /does not balance/
      );
    });
  });
});

describe("exact voucher reversal (reverseVoucherExactlyTx)", () => {
  it("mirrors a posted voucher; the original and the reversal both balance and net to zero", async () => {
    await inRolledBackTransaction(async (tx) => {
      const books = await openBooks(tx);
      const original = await postJournalVoucherTx(tx, {
        companyId: books.companyId,
        voucherDate: DATE,
        notes: "to be reversed",
        optional: false,
        effectiveDate: null,
        currency: "CFA",
        exchangeRate: "600",
        sourceType: "balance-suite-journal",
        sourceId: "to-reverse",
        postingActor: actor,
        auditActor: { userId: actor.userId, username: actor.username },
        entries: [
          { type: "DR", accountType: "ledger", accountId: books.expense, amount: "1000" },
          { type: "CR", accountType: "ledger", accountId: books.cash, amount: "500" },
          { type: "CR", accountType: "ledger", accountId: books.payable, amount: "500" },
        ],
      });
      const originalTotals = await expectBalancedInDatabase(tx, original.voucher.id, { headerIsBaseTotal: false });

      const reversal = await reverseVoucherExactlyTx(
        tx,
        {
          companyId: books.companyId,
          originalVoucherId: original.voucher.id,
          reversalVoucherNumber: unique("REV-"),
          reversalDate: DATE,
          description: "exact reversal",
          actor,
        },
        createDatabaseVoucherReversalLoader(),
        engine
      );
      const reversalVoucher = reversal.voucher as PostedVoucher;
      const reversalTotals = await expectBalancedInDatabase(tx, reversalVoucher.id, { headerIsBaseTotal: false });
      expect(same(reversalTotals.debit, originalTotals.credit)).toBe(true);

      // Per account, the original and its reversal cancel exactly.
      const net = await rows(
        tx,
        sql`SELECT COALESCE(ledger_account_id, 0) AS account,
                   SUM(debit_amount - credit_amount)::text AS net
              FROM voucher_entries
             WHERE voucher_id IN (${original.voucher.id}, ${reversalVoucher.id})
             GROUP BY 1`
      );
      for (const row of net)
        expect(same(String(row.net), 0), `account ${String(row.account)} nets ${String(row.net)}`).toBe(true);
    });
  });
});
