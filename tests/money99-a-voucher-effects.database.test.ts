/** What a voucher change does to everything tied to it: order charges, rent, pay runs and stock. */
import { describe, expect, it } from "vitest";

import { registerVoucherBulkDeleteRoutes } from "../server/routes/voucher-entries/bulk-delete";
import { registerSalesInventoryFixRoutes } from "../server/routes/vouchers/transfer/fix-sales-inventory";
import { rowInserter } from "./helpers/insertRow";
import { routeAlone, whileFailing } from "./helpers/money99aRoute";
import { ledgerOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });
const alive = async (w: FactoryWorld, id: number) =>
  (await w.q("SELECT id FROM vouchers WHERE id = $1 AND deleted_at IS NULL", [id])).length === 1;

async function cashVoucher(w: FactoryWorld, over: Row = {}) {
  const cash = await ledgerOf(w, "TILL", "Cash");
  const cost = await ledgerOf(w, "COST", "Expense");
  const id = await voucherOf(
    w,
    [
      [cost, "50", "0"],
      [cash, "0", "50"],
    ],
    over
  );
  return { id, cash, cost };
}

it("a journal for a customer's order charge corrects the charge, the order total and what the customer owes", async () => {
  await withFactoryWorld(async (w) => {
    const insert = rowInserter(w.one);
    const freight = await ledgerOf(w, "FREIGHT", "Income");
    const customer = await insert("customers", { company_id: w.companyId, code: `${w.tag}C`, legal_name: "Buyer" });
    const order = await insert("customer_orders", {
      company_id: w.companyId,
      customer_id: customer,
      order_date: "2026-06-01",
      status: "LOADING",
      other_charges_total: "20",
      grand_total: "20",
    });
    const charge = await insert("customer_order_charges", {
      order_id: order,
      name: "Freight",
      amount: "20",
      ledger_account_id: freight,
    });
    await insert("customer_balances", {
      company_id: w.companyId,
      customer_id: customer,
      transaction_date: "2026-06-01",
      transaction_type: "SALE",
      reference_type: "INVOICE",
      reference_id: order,
      debit_amount: "20",
      balance: "20",
    });
    const res = await w.agent.post("/api/vouchers/journal").send({
      voucherDate: "2026-06-15",
      clientRequestId: `${w.tag}-j1`,
      entries: [
        { accountType: "customer", accountId: customer, type: "DR", amount: "35.50" },
        { accountType: "ledger", accountId: freight, type: "CR", amount: "35.50" },
      ],
    });
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    expect(
      await w.q(
        `SELECT c.amount::float8 AS charge, c.voucher_id IS NOT NULL AS linked, o.grand_total::float8 AS total, b.balance::float8 AS owed
           FROM customer_order_charges c JOIN customer_orders o ON o.id = c.order_id
           JOIN customer_balances b ON b.reference_id = o.id AND b.customer_id = o.customer_id
          WHERE c.id = $1`,
        [charge]
      )
    ).toEqual([{ charge: 35.5, linked: true, total: 35.5, owed: 35.5 }]);
  });
});

it("the Golden Coast template cannot be asked for on an ordinary journal", async () => {
  await erp(async (w) => {
    const { cash, cost } = await cashVoucher(w);
    const res = await w.agent.post("/api/vouchers/journal").send({
      voucherDate: "2026-06-15",
      goldenCoastOwnerWithdrawalTemplate: true,
      entries: [
        { accountType: "ledger", accountId: cost, type: "DR", amount: "5" },
        { accountType: "ledger", accountId: cash, type: "CR", amount: "5" },
      ],
    });
    expect([res.status, res.body.code]).toEqual([400, "GC_OWNER_WITHDRAWAL_TEMPLATE_NOT_APPLICABLE"]);
    expect(await w.q("SELECT id FROM vouchers WHERE company_id = $1", [w.companyId])).toHaveLength(1);
  });
});

describe("bulk delete", () => {
  it("reopens the pay run a salary voucher paid and its worker deductions", async () => {
    await withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const run = await insert("erp_payroll_runs", {
        company_id: w.companyId,
        date: "2026-06-30",
        created_at: "2026-06-30",
        status: "PAID",
        paid_at: "2026-06-30",
      });
      const employee = await insert("employees", {
        company_id: w.companyId,
        code: `${w.tag}E`,
        first_name: "Erp",
        last_name: "Employee",
        join_date: "2026-01-01",
      });
      await insert("factory_worker_deductions", {
        company_id: w.companyId,
        employee_id: employee,
        amount: "5",
        deduction_date: "2026-06-20",
        applied: true,
        erp_payroll_run_id: run,
      });
      const { id } = await cashVoucher(w, { voucher_number: `SAL-${run}-1` });
      const res = await routeAlone(w, registerVoucherBulkDeleteRoutes)
        .post("/api/vouchers/bulk-delete")
        .send({ voucherIds: [id] });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(await alive(w, id)).toBe(false);
      expect(await w.q("SELECT status, paid_at FROM erp_payroll_runs WHERE id = $1", [run])).toEqual([
        { status: "DRAFT", paid_at: null },
      ]);
      expect(
        await w.q("SELECT applied, erp_payroll_run_id FROM factory_worker_deductions WHERE employee_id = $1", [
          employee,
        ])
      ).toEqual([{ applied: false, erp_payroll_run_id: null }]);
    });
  });

  it("gives the month's rent back as unpaid", async () => {
    await withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const { id } = await cashVoucher(w);
        const unit = await insert("property_units", {
          company_id: w.companyId,
          location_group: "A",
          unit_number: "1",
          unit_type: "SHOP",
        });
        const contract = await insert("property_contracts", {
          company_id: w.companyId,
          unit_id: unit,
          tenant_name: "Tenant",
          start_date: "2026-01-01",
        });
        const rent = { company_id: w.companyId, contract_id: contract, unit_id: unit };
        const row = await insert("property_monthly_ledger", { ...rent, year: 2026, month: 6, paid_amount: "50" });
        await insert("property_payments", {
          ...rent,
          for_year: 2026,
          for_month: 6,
          payment_date: "2026-06-15",
          amount: "50",
          voucher_id: id,
          ledger_row_id: row,
        });
        const bulk = () =>
          routeAlone(w, registerVoucherBulkDeleteRoutes)
            .post("/api/vouchers/bulk-delete")
            .send({ voucherIds: [id] });
        expect((await bulk()).status).toBe(200);
        expect(
          await w.q("SELECT paid_amount::float8 AS paid FROM property_monthly_ledger WHERE id = $1", [row])
        ).toEqual([{ paid: 0 }]);
        expect(await w.q("SELECT id FROM property_payments WHERE voucher_id = $1", [id])).toEqual([]);
      },
      { companyType: "properties" }
    );
  });
});

describe("sales stock", () => {
  async function sale(w: FactoryWorld) {
    const insert = rowInserter(w.one);
    const shop = await insert("locations", { company_id: w.companyId, code: `${w.tag}S`, name: "Shop" });
    const item = await insert("stock_items", { company_id: w.companyId, code: `${w.tag}I`, name: "Bale", uom: "PCS" });
    const stock = (location: number, quantity: string, value: string) =>
      insert("inventory", {
        company_id: w.companyId,
        location_id: location,
        stock_item_id: item,
        quantity,
        average_rate: "10",
        total_value: value,
      });
    const quantities = () =>
      w.q(
        "SELECT location_id AS location, quantity::float8 AS quantity FROM inventory WHERE company_id = $1 ORDER BY id",
        [w.companyId]
      );
    return { insert, shop, item, stock, quantities };
  }

  it("moves with a sale that is corrected to another location", async () => {
    await erp(async (w) => {
      const { insert, shop, item, stock, quantities } = await sale(w);
      await stock(w.locationId, "3", "30");
      await stock(shop, "9", "90");
      const { id, cash, cost } = await cashVoucher(w, { voucher_type: "Sales", location_id: w.locationId });
      await insert("sales_items", {
        voucher_id: id,
        stock_item_id: item,
        quantity: "2",
        cost_price: "10",
        selling_price: "25",
        total_cost: "20",
        total_sales: "50",
        profit: "30",
      });
      const res = await w.agent.put(`/api/vouchers/${id}/with-entries`).send({
        voucher: { voucherType: "Sales", voucherDate: "2026-06-15", locationId: shop },
        entries: [
          { ledgerAccountId: cost, debitAmount: "50", creditAmount: "0" },
          { ledgerAccountId: cash, debitAmount: "0", creditAmount: "50" },
        ],
      });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(await quantities()).toEqual([
        { location: w.locationId, quantity: 5 },
        { location: shop, quantity: 7 },
      ]);
    });
  });

  it("the clean-up clears a negative quantity only where nothing was ever sold", async () => {
    await erp(async (w) => {
      const { insert, shop, item, stock, quantities } = await sale(w);
      await stock(w.locationId, "-2", "-20");
      await stock(shop, "-3", "-30");
      const { id } = await cashVoucher(w, { voucher_type: "Sales", location_id: shop });
      await insert("sales_items", {
        voucher_id: id,
        stock_item_id: item,
        quantity: "3",
        cost_price: "10",
        selling_price: "20",
        total_cost: "30",
        total_sales: "60",
        profit: "30",
      });
      const fix = () => routeAlone(w, registerSalesInventoryFixRoutes).post("/api/admin/fix-sales-inventory").send({});
      expect((await whileFailing(w, /from "inventory"/, () => fix())).status).toBe(500);
      expect((await fix()).body).toMatchObject({
        negativeInventoryFound: 2,
        cleaned: [{ locationName: expect.any(String) }],
      });
      expect(await quantities()).toEqual([
        { location: w.locationId, quantity: 0 },
        { location: shop, quantity: -3 },
      ]);
    });
  });
});
