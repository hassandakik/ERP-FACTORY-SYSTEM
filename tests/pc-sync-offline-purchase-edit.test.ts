/**
 * Full offline mode: a purchase order repriced on a PC reposts its voucher and
 * container there, and does the same once in the cloud; and an Admin on a PC may
 * open the label printer settings, while nobody is let in without the right role.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { rowInserter } from "./helpers/insertRow";
import { createPcFactoryHarness, type PcFactoryHarness } from "./helpers/pcFactoryHarness";

const PREFIX = "pcpurch";
let h: PcFactoryHarness;
let order: number;
let shirts: number;
let voucher: number;
let container: number;

const insert = rowInserter(async (sql, values) => {
  const { rows } = await pool.query<{ id: number }>(sql, values);
  return rows[0].id;
});

beforeAll(async () => {
  h = await createPcFactoryHarness(PREFIX, "pcsync_local_purchase_test", async ({ companyId: company_id }) => {
    await pool.query("UPDATE companies SET company_type = 'factory' WHERE id = $1", [company_id]);
    const account = (code: string, name: string, account_type: string) =>
      insert("ledger_accounts", { company_id, code, name, account_type });
    const purchases = await account("PPUR", "Purchases", "Expense");
    const supplierAccount = await account("PSUP", "Baler Ltd", "Liability");
    const supplier_id = await insert("suppliers", {
      company_id,
      code: "PSUPP",
      legal_name: "Baler Ltd",
      email: "baler@example.test",
    });
    container = await insert("containers", {
      company_id,
      supplier_id,
      container_number: "PCPO1",
      import_date: "2026-04-01",
      status: "OTW",
    });
    shirts = await insert("stock_items", { company_id, code: "PSHIRT", name: "Shirts", uom: "BALE" });
    voucher = await insert("vouchers", {
      company_id,
      voucher_number: "PCPUR-1",
      voucher_type: "Purchase",
      voucher_date: "2026-04-01",
      total_amount: "100",
      description: "Purchase",
    });
    await pool.query(
      `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount)
       VALUES ($1, $2, 100, 0), ($1, $3, 0, 100)`,
      [voucher, purchases, supplierAccount]
    );
    order = await insert("purchase_orders", {
      company_id,
      container_id: container,
      supplier_id,
      po_number: "PCPO-1",
      items_total: "100",
      currency: "USD",
      voucher_id: voucher,
    });
    await insert("po_line_items", {
      po_id: order,
      stock_item_id: shirts,
      item_name: "Shirts",
      quantity: "10",
      rate: "10",
      line_total: "100",
    });
  });
}, 300_000);

afterAll(async () => {
  await h?.close();
}, 120_000);

const POSTED = `SELECT sum(debit_amount)::float8 AS dr, sum(credit_amount)::float8 AS cr,
                       (SELECT grand_total::float8 FROM containers WHERE id = $2) AS container
                  FROM voucher_entries WHERE voucher_id = $1`;

describe("purchases and printer settings on a PC offline", () => {
  beforeEach(() => h.clearOutbox());

  it("reprices a purchase order with its voucher and container, and once in the cloud", async () => {
    const items = [{ stockItemId: shirts, itemName: "Shirts", quantity: "12", rate: "10" }];
    const edited = await h.pc.patch(`/api/purchase-orders/${order}`).send({ items, freight: "20" });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    const after = { dr: 140, cr: 140, container: 140 };
    expect((await h.copy.local.query(POSTED, [voucher, container])).rows[0]).toEqual(after);
    expect((await pool.query(POSTED, [voucher, container])).rows[0]).toMatchObject({ dr: 100, cr: 100 });
    expect(await h.deliverAll()).toHaveLength(1);
    expect((await pool.query(POSTED, [voucher, container])).rows[0]).toEqual(after);
  });

  it("opens the label printer settings by role, keeps nothing, and refuses a wrong approval", async () => {
    const path = "/api/factory/print-settings-authorize";
    const admin = await h.pc.post(path).send({});
    expect(admin.status, JSON.stringify(admin.body)).toBe(200);
    expect(admin.body).toEqual({ authorized: true });
    await h.copy.local.query("UPDATE user_company_roles SET role = 'POS' WHERE user_id = $1", [h.ctx.userId]);
    const other = await h.pc.post(path).send({});
    expect(other.body).not.toEqual({ authorized: true });
    const approval = await h.pc.post(path).send({ username: `${PREFIX}_testuser`, password: "wrong" });
    expect(approval.status).toBe(403);
    expect(await h.outbox()).toEqual([]);
  });
});
