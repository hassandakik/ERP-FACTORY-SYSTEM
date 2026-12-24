/**
 * Editing the items of a purchase order moves each line of its purchase voucher by
 * the right amount. A voucher whose freight has lines of its own used to have every
 * line set to one total: parent-paid freight left it out of balance, and own-paid
 * freight credited the freight account with the price of the goods.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { deleteAuditLogRowsForTests } from "./helpers/auditLogCleanup";
import { withFixtureTransaction } from "./helpers/voucherFixtureTransaction";
import { pool } from "../server/db";
import { planEditedPurchaseVoucher } from "../server/routes/containers/editedPurchaseVoucherLines";
import { toMoney } from "../server/lib/money";

const PREFIX = `poiefv${Date.now().toString(36)}`;
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let supplierId = 0;
let purchases = 0;
let payable = 0;
let freightAccount = 0;
let sequence = 0;

type Line = [account: number, debit: number, credit: number, narration: string];

async function insertedId(sql: string, params: unknown[]) {
  return (await pool.query<{ id: number }>(sql, params)).rows[0].id;
}

const account = (name: string, type: string) =>
  insertedId(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, active)
     VALUES ($1, $2, $3, $4, '0', true) RETURNING id`,
    [ctx.companyId, `${PREFIX}-${name}`, `${PREFIX} ${name}`, type]
  );

/** An order for 10 at 10.00 plus 20.00 freight, with the given voucher lines. */
async function order(freightPaidBy: string, lines: Line[]) {
  sequence += 1;
  const total = lines.reduce((sum, line) => sum + line[1], 0);
  const containerId = await insertedId(
    `INSERT INTO containers (company_id, container_number, supplier_id, status, import_date, items_total, charges_total, grand_total)
     VALUES ($1, $2, $3, 'OTW', '2026-06-01', '100', '20', '120') RETURNING id`,
    [ctx.companyId, `${PREFIX}-C${sequence}`, supplierId]
  );
  // Written together: the balance guard checks the voucher at COMMIT.
  const voucherId = await withFixtureTransaction(async (client) => {
    const voucher = await client.query<{ id: number }>(
      `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, currency)
       VALUES ($1, $2, 'Purchase', '2026-06-01', $3, 'USD') RETURNING id`,
      [ctx.companyId, `${PREFIX}-V${sequence}`, total]
    );
    for (const [ledgerAccountId, debit, credit, narration] of lines) {
      await client.query(
        `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount, narration)
         VALUES ($1, $2, $3, $4, $5)`,
        [voucher.rows[0].id, ledgerAccountId, debit, credit, narration]
      );
    }
    return voucher.rows[0].id;
  });
  const poId = await insertedId(
    `INSERT INTO purchase_orders (company_id, po_number, container_id, supplier_id, currency, items_total, freight,
       surcharge, fumigation, document_charges, discount, other_charges, status, voucher_id, freight_paid_by,
       freight_own_account_id, freight_parent_account_id)
     VALUES ($1, $2, $3, $4, 'USD', '100', '20', '0', '0', '0', '0', '0', 'Open', $5, $6, $7, $8) RETURNING id`,
    [
      ctx.companyId,
      `${PREFIX}-PO${sequence}`,
      containerId,
      supplierId,
      voucherId,
      freightPaidBy,
      freightPaidBy === "own" ? freightAccount : null,
      freightPaidBy === "parent" ? freightAccount : null,
    ]
  );
  return { poId, voucherId };
}

/** Raises the price of the ten bales from 10.00 to 15.00. */
const reprice = (poId: number, extra: Record<string, unknown> = {}) =>
  agent
    .patch(`/api/purchase-orders/${poId}`)
    .send({ items: [{ stockItemId: ctx.stockItemIds[0], itemName: "Bale", quantity: "10", rate: "15" }], ...extra });

async function voucherAfter(voucherId: number) {
  const { rows: entries } = await pool.query<{ account: number; debit: string; credit: string }>(
    `SELECT ledger_account_id AS account, debit_amount::text AS debit, credit_amount::text AS credit
       FROM voucher_entries WHERE voucher_id = $1 ORDER BY id`,
    [voucherId]
  );
  const { rows } = await pool.query<{ total: string }>(
    `SELECT total_amount::text AS total FROM vouchers WHERE id = $1`,
    [voucherId]
  );
  return { total: rows[0].total, lines: entries.map((entry) => [entry.account, entry.debit, entry.credit]) };
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  agent = request.agent(ctx.app);
  await agent
    .post("/api/auth/login")
    .send({ username: `${PREFIX}_testuser`, password: "testpassword123" })
    .expect(200);
  await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId }).expect(200);
  supplierId = await insertedId(
    `INSERT INTO suppliers (code, legal_name, email, active) VALUES ($1, $2, $3, true) RETURNING id`,
    [PREFIX, `${PREFIX} Supplier`, `${PREFIX}@example.test`]
  );
  purchases = await account("Purchases", "Expense");
  payable = await account("Payable", "Liability");
  freightAccount = await account("Freight", "Liability");
}, 120000);

afterAll(async () => {
  await deleteAuditLogRowsForTests(pool, "company_id = $1", [ctx.companyId]);
  await pool.query(`DELETE FROM accounting_posting_requests WHERE company_id = $1`, [ctx.companyId]);
  await pool.query(`DELETE FROM voucher_entries WHERE voucher_id IN (SELECT id FROM vouchers WHERE company_id = $1)`, [
    ctx.companyId,
  ]);
  await pool.query(`DELETE FROM po_line_items WHERE po_id IN (SELECT id FROM purchase_orders WHERE company_id = $1)`, [
    ctx.companyId,
  ]);
  await pool.query(`DELETE FROM purchase_orders WHERE company_id = $1`, [ctx.companyId]);
  await cleanupTestData(PREFIX);
  await pool.query(`DELETE FROM suppliers WHERE id = $1`, [supplierId]);
  closeTestServer();
}, 120000);

describe("editing the items of an order whose freight has its own voucher lines", () => {
  it("keeps the freight line when the parent pays the freight", async () => {
    const { poId, voucherId } = await order("parent", [
      [purchases, 100, 0, "Purchases"],
      [purchases, 20, 0, "Freight (paid by the parent)"],
      [payable, 0, 120, "Parent paid supplier"],
    ]);
    const response = await reprice(poId);
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(await voucherAfter(voucherId)).toEqual({
      total: "170.00",
      lines: [
        [purchases, "150.00", "0.00"],
        [purchases, "20.00", "0.00"],
        [payable, "0.00", "170.00"],
      ],
    });
  });

  it("credits the freight account with the freight only", async () => {
    const own = await order("own", [
      [purchases, 100, 0, "Goods"],
      [payable, 0, 100, "Supplier"],
      [purchases, 20, 0, "Freight - PO"],
      [freightAccount, 0, 20, "Freight - PO"],
    ]);
    expect((await reprice(own.poId)).status).toBe(200);
    expect(await voucherAfter(own.voucherId)).toEqual({
      total: "170.00",
      lines: [
        [purchases, "150.00", "0.00"],
        [payable, "0.00", "150.00"],
        [purchases, "20.00", "0.00"],
        [freightAccount, "0.00", "20.00"],
      ],
    });

    const sameBooks = await order("parent", [
      [purchases, 120, 0, "Purchases"],
      [payable, 0, 100, "Supplier"],
      [freightAccount, 0, 20, "Freight - PO"],
    ]);
    expect((await reprice(sameBooks.poId, { freight: "30" })).status).toBe(200);
    expect((await voucherAfter(sameBooks.voucherId)).lines).toEqual([
      [purchases, "180.00", "0.00"],
      [payable, "0.00", "150.00"],
      [freightAccount, "0.00", "30.00"],
    ]);
  });

  it("removes the freight lines when the supplier now pays the freight", async () => {
    const { poId, voucherId } = await order("own", [
      [purchases, 100, 0, "Goods"],
      [payable, 0, 100, "Supplier"],
      [purchases, 20, 0, "Freight - PO"],
      [freightAccount, 0, 20, "Freight - PO"],
    ]);
    expect((await reprice(poId, { freightPaidBy: "supplier" })).status).toBe(200);
    expect(await voucherAfter(voucherId)).toEqual({
      total: "170.00",
      lines: [
        [purchases, "170.00", "0.00"],
        [payable, "0.00", "170.00"],
      ],
    });
  });

  it("saves nothing when the voucher has lines it cannot place", async () => {
    const { poId, voucherId } = await order("supplier", [
      [purchases, 60, 0, "Goods"],
      [freightAccount, 60, 0, "Something else"],
      [payable, 0, 120, "Supplier"],
    ]);
    const before = await voucherAfter(voucherId);
    const response = await reprice(poId);
    expect(response.status).toBe(409);
    expect(response.body.message).toContain("Reverse it and post it again");
    expect(await voucherAfter(voucherId)).toEqual(before);
  });
});

describe("planEditedPurchaseVoucher", () => {
  const line = (id: number, ledgerAccountId: number, debit: string, credit: string, narration = "") => ({
    id,
    ledgerAccountId,
    debitAmount: debit,
    creditAmount: credit,
    narration,
  });
  const amounts = {
    goods: toMoney("150"),
    freight: toMoney("20"),
    freightPaidBy: "own",
    previousFreightAccountIds: [9],
    freightAccountId: 9,
  };

  it("leaves own-paid freight out when it was posted on a voucher of its own", () => {
    const plan = planEditedPurchaseVoucher([line(1, 5, "100", "0"), line(2, 6, "0", "100")], amounts);
    expect(plan.total.toFixed(2)).toBe("150.00");
    expect(plan.updates.map((update) => [update.debit.toFixed(2), update.credit.toFixed(2)])).toEqual([
      ["150.00", "0.00"],
      ["0.00", "150.00"],
    ]);
  });

  it("moves the freight credit to the newly chosen account", () => {
    const plan = planEditedPurchaseVoucher([line(1, 5, "120", "0"), line(2, 6, "0", "100"), line(3, 9, "0", "20")], {
      ...amounts,
      freightPaidBy: "parent",
      freightAccountId: 12,
    });
    expect(plan.updates.at(-1)).toMatchObject({ id: 3, ledgerAccountId: 12 });
    expect(plan.deletedIds).toEqual([]);
  });

  it("refuses a voucher whose freight is debited but not credited", () => {
    expect(() =>
      planEditedPurchaseVoucher(
        [line(1, 5, "100", "0"), line(2, 9, "20", "0", "Freight"), line(3, 6, "0", "100"), line(4, 7, "0", "20")],
        amounts
      )
    ).toThrow("Reverse it and post it again");
  });
});
