/**
 * Audit item 4.6: the Factory daybook and customer balances derived from the
 * ledger (migration 0068, docs/engineering/ledger-derived-daybook.md), on
 * real PostgreSQL, for the Factory POS sale family.
 *
 * Sales are written through the real routes (cash, credit, deposits,
 * deductions, a non-USD currency, an edit and a void). The old writers still
 * write factory_daybook_entries and customer_balances; the test proves the
 * ledger-derived models give exactly the same rows and balances
 * (factory_ledger_derivation_mismatches is empty), and that the daybook
 * reader returns the same page from either source.
 */
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { reconcileLedgerDerivedDaybook } from "../scripts/reconcile-ledger-derived-daybook.mjs";
import { FACTORY_DAYBOOK_SOURCE_ENV, factoryDaybookSource } from "../server/services/factory/ledgerDerivedDaybook";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const TEST_PREFIX = "fledgerday";

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let customerId: number;
let cashAccountId: number;
let expenseAccountId: number;
const saleIds: number[] = [];

async function seedAccount(code: string, accountType: string): Promise<number> {
  const row = await pool.query<{ id: number }>(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, active)
     VALUES ($1, $2, $3, $4, '0', true) RETURNING id`,
    [ctx.companyId, `${TEST_PREFIX}-${code}`, `${TEST_PREFIX} ${code}`, accountType]
  );
  return row.rows[0].id;
}

const items = [{ productName: "Mixed bale", quantity: 2, unitPrice: "50" }];

async function createSale(body: Record<string, unknown>): Promise<number> {
  const response = await agent.post("/api/factory/pos/sale").send({ items, txDate: "2026-10-01", ...body });
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  saleIds.push(response.body.id);
  return response.body.id;
}

async function scoped<T>(work: (client: import("pg").PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`SELECT set_config('app.current_company_id', $1, true)`, [String(ctx.companyId)]);
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } finally {
    client.release();
  }
}

async function mismatches() {
  return scoped(async (client) => {
    const result = await client.query(`SELECT * FROM factory_ledger_derivation_mismatches WHERE company_id = $1`, [
      ctx.companyId,
    ]);
    return result.rows;
  });
}

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  await pool.query(`UPDATE companies SET company_type = 'factory' WHERE id = $1`, [ctx.companyId]);
  agent = request.agent(ctx.app);
  const login = await agent
    .post("/api/auth/login")
    .send({ username: `${TEST_PREFIX}_testuser`, password: "testpassword123" });
  if (login.status !== 200) throw new Error(`Login failed: ${login.status}`);
  await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId });

  const customer = await pool.query<{ id: number }>(
    `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, $3) RETURNING id`,
    [ctx.companyId, `${TEST_PREFIX}-CUST`, `${TEST_PREFIX} Customer`]
  );
  customerId = customer.rows[0].id;
  cashAccountId = await seedAccount("CASH", "Cash");
  expenseAccountId = await seedAccount("EXP", "Direct Expense");
  await pool.query(
    `INSERT INTO factory_fx_rates (company_id, currency_code, effective_date, rate_to_usd, source)
     VALUES ($1, 'ZMW', '2026-09-01', '0.04', 'manual')`,
    [ctx.companyId]
  );

  await createSale({
    cashAccountId,
    expenses: [{ accountId: expenseAccountId, amount: "5", description: "Loading" }],
  });
  await createSale({ cashAccountId, paymentType: "CREDIT", customerId, depositAmount: "30" });
  await createSale({ cashAccountId, paymentType: "CREDIT", customerId, customerName: `${TEST_PREFIX} Customer` });
  await createSale({
    cashAccountId,
    currencyCode: "ZMW",
    expenses: [
      { accountId: expenseAccountId, amount: "7.5", description: "Transport" },
      { accountId: expenseAccountId, amount: "2.25" },
    ],
  });
  await createSale({ cashAccountId, currencyCode: "ZMW", paymentType: "CREDIT", customerId, depositAmount: "40" });

  const edited = await createSale({ cashAccountId, paymentType: "CREDIT", customerId });
  const edit = await agent
    .put(`/api/factory/pos/sales/${edited}`)
    .send({ items, txDate: "2026-10-01", cashAccountId, paymentType: "CASH" });
  expect(edit.status, JSON.stringify(edit.body)).toBe(200);

  const voided = await createSale({ cashAccountId, paymentType: "CREDIT", customerId, depositAmount: "10" });
  expect((await agent.delete(`/api/factory/pos/sales/${voided}`)).status).toBe(200);
}, 180000);

afterAll(async () => {
  delete process.env[FACTORY_DAYBOOK_SOURCE_ENV];
  const sales = `SELECT id FROM factory_pos_sales WHERE company_id = $1`;
  await pool.query(`DELETE FROM factory_daybook_entries WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(`DELETE FROM customer_balances WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(
    `DELETE FROM voucher_entries WHERE voucher_id IN (SELECT id FROM vouchers WHERE company_id = $1 AND source_module = 'FACTORY_POS')`,
    [ctx.companyId]
  );
  await pool.query(`DELETE FROM vouchers WHERE company_id = $1 AND source_module = 'FACTORY_POS'`, [ctx.companyId]);
  await pool.query(`DELETE FROM factory_pos_sale_items WHERE sale_id IN (${sales})`, [ctx.companyId]);
  await pool.query(`DELETE FROM factory_pos_sales WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(`DELETE FROM factory_fx_rates WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(`DELETE FROM customers WHERE id = $1`, [customerId]);
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60000);

describe("ledger-derived Factory daybook and customer balances", () => {
  it("the seeded sales wrote all three copies", async () => {
    const counts = await scoped(async (client) => {
      const derived = await client.query(
        `SELECT tx_type, count(*)::int AS n FROM factory_ledger_daybook_rows WHERE company_id = $1 GROUP BY 1 ORDER BY 1`,
        [ctx.companyId]
      );
      const customer = await client.query(
        `SELECT count(*)::int AS n FROM factory_ledger_customer_movements WHERE company_id = $1`,
        [ctx.companyId]
      );
      return { daybook: derived.rows, customer: customer.rows[0].n };
    });
    // 6 live sales (one voided); 3 deductions over two sales.
    expect(counts.daybook).toEqual([
      { tx_type: "BALE_SALE", n: 6 },
      { tx_type: "POS_EXPENSE", n: 3 },
    ]);
    // Credit sales with an unpaid part: deposit 30, no deposit, ZMW deposit 40.
    expect(counts.customer).toBe(3);
  });

  it("derived daybook rows and customer balances equal the stored ones exactly", async () => {
    expect(await mismatches()).toEqual([]);
  });

  it("reports a stored daybook row that drifted from the ledger", async () => {
    const saleId = saleIds[0];
    await pool.query(
      `UPDATE factory_daybook_entries SET amount_currency = amount_currency + 1
        WHERE company_id = $1 AND reference_table = 'factory_pos_sales' AND reference_id = $2 AND tx_type = 'BALE_SALE'`,
      [ctx.companyId, saleId]
    );
    try {
      const rows = await mismatches();
      expect(rows.map((row) => [row.model, row.reference_id, row.stored_rows, row.derived_rows])).toEqual(
        expect.arrayContaining([
          ["daybook", saleId, "1", "0"],
          ["daybook", saleId, "0", "1"],
        ])
      );
      const client = await pool.connect();
      try {
        const report = await reconcileLedgerDerivedDaybook(client, { companyId: ctx.companyId });
        expect(report.summary).toEqual([
          { company_id: ctx.companyId, model: "daybook", family: "factory_pos_sale", differences: 2 },
        ]);
      } finally {
        client.release();
      }
    } finally {
      await pool.query(
        `UPDATE factory_daybook_entries SET amount_currency = amount_currency - 1
          WHERE company_id = $1 AND reference_table = 'factory_pos_sales' AND reference_id = $2 AND tx_type = 'BALE_SALE'`,
        [ctx.companyId, saleId]
      );
    }
    expect(await mismatches()).toEqual([]);
  });

  it("the daybook page is the same from the stored rows and from the ledger", async () => {
    const page = async (source: string) => {
      process.env[FACTORY_DAYBOOK_SOURCE_ENV] = source;
      const response = await agent.get("/api/factory/daybook?page=1&limit=100&startDate=2026-09-01&endDate=2026-12-31");
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      return response.body;
    };
    const stored = await page("stored");
    const ledger = await page("ledger");
    expect(stored.items.length).toBeGreaterThanOrEqual(9);
    expect(ledger).toEqual(stored);
  });

  it("reading the ledger, a drifted stored copy no longer changes what the daybook shows", async () => {
    const saleId = saleIds[0];
    const saleRow = async (source: string) => {
      process.env[FACTORY_DAYBOOK_SOURCE_ENV] = source;
      const response = await agent.get("/api/factory/daybook?page=1&limit=100&startDate=2026-09-01&endDate=2026-12-31");
      expect(response.status).toBe(200);
      return (response.body.items as Array<{ txType: string; referenceId: number; amountCurrency: string }>).find(
        (row) => row.txType === "BALE_SALE" && row.referenceId === saleId
      );
    };
    await pool.query(
      `UPDATE factory_daybook_entries SET amount_currency = '999.00'
        WHERE company_id = $1 AND reference_table = 'factory_pos_sales' AND reference_id = $2 AND tx_type = 'BALE_SALE'`,
      [ctx.companyId, saleId]
    );
    try {
      expect((await saleRow("stored"))?.amountCurrency).toBe("999.00");
      expect((await saleRow("ledger"))?.amountCurrency).toBe("100.00");
    } finally {
      await pool.query(
        `UPDATE factory_daybook_entries SET amount_currency = '100.00'
          WHERE company_id = $1 AND reference_table = 'factory_pos_sales' AND reference_id = $2 AND tx_type = 'BALE_SALE'`,
        [ctx.companyId, saleId]
      );
    }
  });

  it("keeps showing the stored rows of a sale with no FPOS-RCPT voucher (legacy posting)", async () => {
    const legacySale = await createSale({ cashAccountId });
    // A sale posted before FPOS-RCPT existed carries an FPOS-{sale}-{timestamp} voucher.
    await pool.query(
      `UPDATE vouchers SET voucher_number = $2 WHERE company_id = $1 AND voucher_number = $3 AND deleted_at IS NULL`,
      [ctx.companyId, `FPOS-${legacySale}-1700000000000`, `FPOS-RCPT-${legacySale}`]
    );
    process.env[FACTORY_DAYBOOK_SOURCE_ENV] = "ledger";
    const response = await agent.get("/api/factory/daybook?page=1&limit=100&startDate=2026-09-01&endDate=2026-12-31");
    expect(response.status).toBe(200);
    const rows = (response.body.items as Array<{ txType: string; referenceId: number }>).filter(
      (row) => row.referenceId === legacySale && row.txType === "BALE_SALE"
    );
    expect(rows).toHaveLength(1);
    // The reconciliation names it: a stored row the ledger model does not derive.
    const listed = (await mismatches()).filter((row) => row.reference_id === legacySale);
    expect(listed.map((row) => [row.model, row.stored_rows, row.derived_rows])).toEqual([["daybook", "1", "0"]]);
  });

  it("defaults to the ledger source and accepts 'stored' to go back", async () => {
    expect(factoryDaybookSource({})).toBe("stored");
    expect(factoryDaybookSource({ [FACTORY_DAYBOOK_SOURCE_ENV]: " Stored " })).toBe("stored");
    expect(factoryDaybookSource({ [FACTORY_DAYBOOK_SOURCE_ENV]: "ledger" })).toBe("ledger");
  });
});
