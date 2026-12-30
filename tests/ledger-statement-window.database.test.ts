import type { PoolClient } from "pg";
import { expect, it } from "vitest";
import { pool } from "../server/db";
import { runWithPinnedDbClient } from "../server/lib/pinnedDbClient";
import { runVoucherEntryStatement } from "../server/services/account-transaction-pagination/voucherEntryStatement";
import { defined } from "@shared/defined";

async function seedStatement(client: PoolClient) {
  await client.query(`
    CREATE TEMP TABLE vouchers (
      id integer PRIMARY KEY, voucher_number text, voucher_type text DEFAULT 'Journal',
      voucher_date date DEFAULT '2026-10-02', effective_date date, description text,
      company_id integer DEFAULT 1, created_at timestamp DEFAULT '2026-10-02',
      currency text DEFAULT 'EUR', optional boolean DEFAULT false, deleted_at timestamp
    ) ON COMMIT DROP;
    CREATE TEMP TABLE voucher_entries (
      id serial PRIMARY KEY, voucher_id integer, ledger_account_id integer, narration text,
      debit_amount numeric DEFAULT 0, credit_amount numeric DEFAULT 0, transaction_currency text DEFAULT 'EUR',
      transaction_debit_amount numeric DEFAULT 0, transaction_credit_amount numeric DEFAULT 0,
      base_debit_amount numeric, base_credit_amount numeric, historical_exchange_rate numeric, rate_convention text
    ) ON COMMIT DROP;
    CREATE TEMP TABLE ledger_accounts (
      id integer PRIMARY KEY, company_id integer, is_hidden boolean, active boolean,
      deleted_at timestamp, opening_balance numeric
    ) ON COMMIT DROP;
    INSERT INTO ledger_accounts VALUES (881, 1, true, false, NULL, 0);
    INSERT INTO vouchers (id, voucher_number) SELECT n, 'V' || n FROM generate_series(1, 7) n;
    UPDATE vouchers SET effective_date = '2026-09-30' WHERE id = 1;
    UPDATE vouchers SET optional = true WHERE id = 4;
    UPDATE vouchers SET deleted_at = '2026-10-03' WHERE id = 5;
    UPDATE vouchers SET company_id = 2 WHERE id = 6;
    UPDATE vouchers SET effective_date = '2026-11-01' WHERE id = 7;
    INSERT INTO voucher_entries
      (voucher_id, ledger_account_id, debit_amount, credit_amount, transaction_debit_amount,
       transaction_credit_amount, base_debit_amount, base_credit_amount, narration) VALUES
      (1,1007,5,0,4,0,5,0,'opening'),
      (2,1007,2.11,0,2,0,2.11,0,'primary'),
      (2,881,0.22,0,0.2,0,NULL,NULL,'retired'),
      (2,555,0,2.33,0,2.20,0,2.33,'other account'),
      (3,1007,0,1.01,0,0.9,0,1.01,'credit'),
      (4,1007,70,0,0,0,NULL,NULL,'optional'),
      (5,1007,70,0,0,0,NULL,NULL,'deleted'),
      (6,1007,70,0,0,0,NULL,NULL,'other company'),
      (7,1007,70,0,0,0,NULL,NULL,'after cutoff')
  `);
}

const options = {
  kind: "ledger" as const,
  accountId: 1007,
  companyId: 1,
  pagination: { page: 1, limit: 1, offset: 0 },
  dates: { rawStart: "2026-10-01", effectiveEndDate: "2026-10-31", businessDate: "2026-10-31", asOfDate: "2026-10-31" },
};

it("groups only matching current and retired ledger lines across equal-date cursor and offset pages", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await seedStatement(client);
    await runWithPinnedDbClient(client, async () => {
      const first = await runVoucherEntryStatement({ ...options, continuous: { limit: 1 } });
      expect(first).toMatchObject({
        total: 2,
        periodPreNetBalance: 5,
        periodDebitTotal: 2.33,
        periodCreditTotal: 1.01,
        hasMore: true,
        nextCursor: expect.any(String),
        chunkOpeningNet: 5,
        transactions: [
          {
            voucherId: 2,
            debitAmount: "2.33",
            creditAmount: "0",
            narration: "primary | retired",
            transactionDebitAmount: "2.2",
            baseDebitAmount: null,
            baseCreditAmount: null,
          },
        ],
        currencySummary: { totalsProvisional: true, unresolvedEntryCount: 1 },
      });
      expect(first.closingNetBalance).toBeCloseTo(6.32);
      const next = await runVoucherEntryStatement({
        ...options,
        continuous: { limit: 1, token: defined(first.nextCursor, "first.nextCursor") },
      });
      expect(next).toMatchObject({
        total: 2,
        hasMore: false,
        nextCursor: null,
        chunkOpeningNet: 7.33,
        transactions: [{ voucherId: 3, creditAmount: "1.01", baseCreditAmount: "1.01" }],
        currencySummary: { nativeCreditByCurrency: { EUR: "0.900000" }, historicalBaseCreditTotal: "1.010000" },
      });
      const offset = await runVoucherEntryStatement({ ...options, pagination: { page: 2, limit: 1, offset: 1 } });
      expect(offset.transactions).toEqual(next.transactions);
      expect(offset.preNetBalance).toBe(next.preNetBalance);
      expect(offset.closingNetBalance).toBe(first.closingNetBalance);

      await client.query("UPDATE ledger_accounts SET active = true WHERE id = 881");
      const unmerged = await runVoucherEntryStatement({ ...options, continuous: { limit: 1 } });
      expect(unmerged.periodDebitTotal).toBe(2.11);
      expect(unmerged.transactions[0]).toMatchObject({ narration: "primary", baseDebitAmount: "2.11" });
      const empty = await runVoucherEntryStatement({ ...options, accountId: 999, continuous: { limit: 1 } });
      expect(empty).toMatchObject({ total: 0, hasMore: false, transactions: [], closingNetBalance: 0 });
    });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

it("brings forward the retired rent account's lines only while it is archived", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await seedStatement(client);
    await client.query("INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount) VALUES (1, 881, 3)");
    await runWithPinnedDbClient(client, async () => {
      const page = async () => (await runVoucherEntryStatement(options)).periodPreNetBalance;
      expect(await page()).toBe(8);
      await client.query("UPDATE ledger_accounts SET active = true WHERE id = 881");
      expect(await page()).toBe(5);
    });
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
