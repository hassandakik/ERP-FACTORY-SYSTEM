/**
 * POS sale edits and payment/receipt edits rewrite their voucher lines through
 * the posting engine's entry writer (replaceVoucherEntriesTx, audit item 3.7).
 *
 * The inline snapshots were recorded by running these scenarios against the
 * old delete-and-insert code; the converted edits must leave the same
 * voucher_entries rows: accounts, amounts in every currency column, rates and
 * narrations.
 */
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const TEST_PREFIX = "vedeng";
const DATE = new Date().toISOString().split("T")[0];
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;

/** The voucher's lines by account name, in a fixed order (row ids may differ). */
async function lines(voucherId: number) {
  const { rows } = await pool.query(
    `SELECT CASE WHEN ve.ledger_account_id = $2 THEN 'cash' WHEN ve.ledger_account_id = $3 THEN 'sales'
                 ELSE COALESCE(la.account_type, 'other') END AS account,
            ve.debit_amount::text AS dr, ve.credit_amount::text AS cr, ve.transaction_currency AS cur,
            ve.transaction_debit_amount::text AS tdr, ve.transaction_credit_amount::text AS tcr,
            ve.base_debit_amount::text AS bdr, ve.base_credit_amount::text AS bcr,
            ve.historical_exchange_rate::text AS rate, ve.narration
       FROM voucher_entries ve
       LEFT JOIN ledger_accounts la ON la.id = ve.ledger_account_id
      WHERE ve.voucher_id = $1
      ORDER BY ve.narration, ve.debit_amount, ve.credit_amount`,
    [voucherId, ctx.cashAccountId, ctx.salesAccountId]
  );
  return rows;
}

interface CreatedVoucherBody {
  voucher?: { id?: number };
  voucherId?: number;
  sale?: { id?: number };
  id?: number;
}
const idOf = (body: CreatedVoucherBody) => Number(body?.voucher?.id ?? body?.voucherId ?? body?.sale?.id ?? body?.id);

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  agent = request.agent(ctx.app);
  await agent.post("/api/auth/login").send({ username: `${TEST_PREFIX}_testuser`, password: "testpassword123" });
  await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId });
  await pool.query(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     VALUES ($1, $2, $3, 200, 10, 2000) ON CONFLICT DO NOTHING`,
    [ctx.companyId, ctx.locationId, ctx.stockItemIds[0]]
  );
}, 60000);

afterAll(async () => {
  for (const table of [
    "canonical_stock_movement_audit",
    "canonical_stock_movement_requests",
    "canonical_stock_movements",
  ]) {
    await pool.query(`DELETE FROM ${table} WHERE company_id = $1`, [ctx.companyId]);
  }
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 30000);

describe("voucher edits rewrite lines through the posting engine", () => {
  it("a POS sale edit leaves the same lines as before", async () => {
    const created = await agent.post("/api/pos/sales").send({
      locationId: ctx.locationId,
      items: [{ stockItemId: ctx.stockItemIds[0], quantity: 5, rate: 50 }],
      paymentAccountType: "ledger",
      paymentAccountId: ctx.cashAccountId,
      voucherDate: DATE,
    });
    expect(created.status, JSON.stringify(created.body)).toBeLessThan(300);
    const voucherId = idOf(created.body);

    const edited = await agent.put(`/api/vouchers/${voucherId}/sales`).send({
      locationId: ctx.locationId,
      items: [{ stockItemId: ctx.stockItemIds[0], quantity: 2, sellingPrice: 45 }],
      paymentAccountType: "ledger",
      paymentAccountId: ctx.cashAccountId,
    });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    expect(await lines(voucherId)).toMatchInlineSnapshot(`
      [
        {
          "account": "sales",
          "bcr": "90.000000",
          "bdr": "0.000000",
          "cr": "90.00",
          "cur": "USD",
          "dr": "0.00",
          "narration": "POS Sale - vedeng_Warehouse1",
          "rate": "1.0000000000",
          "tcr": "90.000000",
          "tdr": "0.000000",
        },
        {
          "account": "cash",
          "bcr": "0.000000",
          "bdr": "90.000000",
          "cr": "0.00",
          "cur": "USD",
          "dr": "90.00",
          "narration": "POS Sale - vedeng_Warehouse1",
          "rate": "1.0000000000",
          "tcr": "0.000000",
          "tdr": "90.000000",
        },
      ]
    `);
  });

  it("a payment edit that keeps one line and changes the amount leaves the same lines as before", async () => {
    const body = (amount: string, notes: string) => ({
      voucherType: "Payment",
      voucherDate: DATE,
      paymentAccountType: "ledger",
      paymentAccountId: ctx.cashAccountId,
      entries: [{ accountType: "ledger", accountId: ctx.salesAccountId, amount }],
      notes,
      currency: "USD",
    });
    const created = await agent.post("/api/vouchers/payment-receipt").send(body("100", "before"));
    expect(created.status, JSON.stringify(created.body)).toBeLessThan(300);
    const voucherId = idOf(created.body);

    const same = await agent.patch(`/api/vouchers/${voucherId}/payment-receipt`).send(body("100", "renamed"));
    expect(same.status, JSON.stringify(same.body)).toBe(200);
    expect(await lines(voucherId)).toMatchInlineSnapshot(`
      [
        {
          "account": "cash",
          "bcr": "100.000000",
          "bdr": "0.000000",
          "cr": "100.00",
          "cur": "USD",
          "dr": "0.00",
          "narration": "renamed",
          "rate": "1.0000000000",
          "tcr": "100.000000",
          "tdr": "0.000000",
        },
        {
          "account": "sales",
          "bcr": "0.000000",
          "bdr": "100.000000",
          "cr": "0.00",
          "cur": "USD",
          "dr": "100.00",
          "narration": "renamed",
          "rate": "1.0000000000",
          "tcr": "0.000000",
          "tdr": "100.000000",
        },
      ]
    `);

    const changed = await agent.patch(`/api/vouchers/${voucherId}/payment-receipt`).send(body("80.25", "renamed"));
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    expect(await lines(voucherId)).toMatchInlineSnapshot(`
      [
        {
          "account": "cash",
          "bcr": "80.250000",
          "bdr": "0.000000",
          "cr": "80.25",
          "cur": "USD",
          "dr": "0.00",
          "narration": "renamed",
          "rate": "1.0000000000",
          "tcr": "80.250000",
          "tdr": "0.000000",
        },
        {
          "account": "sales",
          "bcr": "0.000000",
          "bdr": "80.250000",
          "cr": "0.00",
          "cur": "USD",
          "dr": "80.25",
          "narration": "renamed",
          "rate": "1.0000000000",
          "tcr": "0.000000",
          "tdr": "80.250000",
        },
      ]
    `);
  });
});
