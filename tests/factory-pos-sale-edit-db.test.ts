/**
 * PUT /api/factory/pos/sales/:id
 * (server/routes/factory/employee-pos/pos-financial/sale-write-helpers.ts)
 * against PostgreSQL, one rolled-back transaction per test.
 *
 * Pinned: an amount that does not parse, a foreign location or account, an
 * unknown customer and a cash sale without a cash account are refused with the
 * sale, its lines and its bales untouched; a short bale stock aborts the whole
 * edit; an edit re-takes exactly the bales it needs, rebuilds the expense
 * daybook rows and the customer balance (sale and deposit) of a credit sale;
 * and a sale from before bales were recorded gives back its product's most
 * recent SOLD bales at the old location.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ledger, nextSeq, otherCompany } from "./helpers/voucherReadFixture";

async function world(w: FactoryWorld, baleCount = 3) {
  const cash = await ledger(w, "Till", "Cash");
  const expense = await ledger(w, "Loading", "Direct Expense");
  const productId = await w.one(
    `INSERT INTO factory_bale_products (company_id, code, name, article_code, production_price, selling_price)
     VALUES ($1, $2::varchar, $2::text, $3, '40.00', '60.00') RETURNING id`,
    [w.companyId, `${w.tag}P`, `${w.tag}ART`]
  );
  const bales: number[] = [];
  for (let i = 0; i < baleCount; i++) {
    bales.push(
      await w.one(
        `INSERT INTO factory_bales (company_id, bale_code, reference_number, weight_kg, cost_per_kg, total_cost, status,
                                    product_id, erp_location_id, article_code)
         VALUES ($1, $2, $3, 25, 2, 50, 'IN_STOCK', $4, $5, $6) RETURNING id`,
        [w.companyId, `${w.tag}-B`, `${w.tag}-R${nextSeq()}`, productId, w.locationId, `${w.tag}ART`]
      )
    );
  }
  const customer = await w.one(
    `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Credit Co') RETURNING id`,
    [w.companyId, `${w.tag}CU`]
  );
  const line = (quantity: number, unitPrice = "60") => ({ productId, productName: "Shirts", quantity, unitPrice });
  const created = await w.agent.post("/api/factory/pos/sale").send({
    locationId: w.locationId,
    cashAccountId: cash,
    paymentType: "CASH",
    txDate: "2026-10-01",
    items: [line(1)],
  });
  expect(created.status, JSON.stringify(created.body)).toBe(200);
  return { cash, expense, productId, bales, customer, line, saleId: Number(created.body.id) };
}

type World = Awaited<ReturnType<typeof world>>;
const edit = (w: FactoryWorld, saleId: number, body: Record<string, unknown>) =>
  w.agent.put(`/api/factory/pos/sales/${saleId}`).send(body);

async function snapshot(w: FactoryWorld, s: World) {
  const [sale] = await w.q(
    `SELECT total_amount::text AS total, payment_type, customer_id, expenses_json FROM factory_pos_sales WHERE id = $1`,
    [s.saleId]
  );
  const lines = await w.q(`SELECT quantity, unit_price::text FROM factory_pos_sale_items WHERE sale_id = $1`, [
    s.saleId,
  ]);
  const bales = await w.q(`SELECT id, status FROM factory_bales WHERE id = ANY($1) ORDER BY id`, [s.bales]);
  const balances = await w.q(`SELECT reference_type FROM customer_balances WHERE reference_id = $1`, [s.saleId]);
  return { sale, lines, bales, balances };
}

const soldCount = async (w: FactoryWorld, s: World) =>
  (await snapshot(w, s)).bales.filter((b) => b.status === "SOLD").length;

describe("factory POS sale edit refusals", () => {
  it("refuses bad amounts, foreign ids, an unknown customer and a cashless cash sale, changing nothing", () =>
    withFactoryWorld(async (w) => {
      const s = await world(w);
      const before = await snapshot(w, s);
      const foreign = await otherCompany(w);
      const foreignAccount = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Away', 'Cash') RETURNING id`,
        [foreign, `${w.tag}-FA`]
      );
      const foreignLocation = await w.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Away') RETURNING id`,
        [foreign, `${w.tag}-FL`]
      );
      const base = { locationId: w.locationId, cashAccountId: s.cash, paymentType: "CASH", items: [s.line(2)] };
      const cases: [Record<string, unknown>, number, string][] = [
        [{ ...base, items: [s.line(1, "abc")] }, 400, "Invalid amount"],
        [{ ...base, expenses: [{ accountId: s.expense, amount: "x" }] }, 400, "Invalid amount"],
        [{ ...base, locationId: foreignLocation }, 400, "Location not found"],
        [{ ...base, cashAccountId: foreignAccount }, 400, "Account not found"],
        [{ ...base, expenses: [{ accountId: foreignAccount, amount: "1" }] }, 400, "Account not found"],
        [{ ...base, paymentType: "CREDIT", customerId: "2147483000" }, 400, "Customer not found"],
        [{ ...base, cashAccountId: null }, 400, "Choose the cash account that receives this sale's payment."],
      ];
      for (const [body, status, message] of cases) {
        const res = await edit(w, s.saleId, body);
        expect([res.status, res.body.message], message).toEqual([status, message]);
      }
      expect(await snapshot(w, s)).toEqual(before);
    }));

  it("aborts the whole edit when the location holds too few bales", () =>
    withFactoryWorld(async (w) => {
      const s = await world(w, 2);
      const before = await snapshot(w, s);
      const res = await edit(w, s.saleId, { locationId: w.locationId, cashAccountId: s.cash, items: [s.line(3)] });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe(
        'INSUFFICIENT_BALE_STOCK: requested 3 bale(s) of "Shirts" at this location, only 2 available'
      );
      expect(await snapshot(w, s)).toEqual(before);
    }));
});

describe("factory POS sale edit", () => {
  it("re-takes the bales it needs and rebuilds the expense daybook rows", () =>
    withFactoryWorld(async (w) => {
      const s = await world(w);
      expect(await soldCount(w, s)).toBe(1);
      const res = await edit(w, s.saleId, {
        locationId: w.locationId,
        cashAccountId: s.cash,
        customerName: "Walk-in",
        items: [s.line(2, "55")],
        expenses: [
          { accountId: s.expense, description: "", amount: "1.5" },
          { accountId: s.expense, description: "Porter", amount: "2" },
          { accountId: s.expense, amount: "0" },
        ],
      });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body).toMatchObject({ totalAmount: "110.00", paymentType: "CASH", customerName: "Walk-in" });
      expect(String(res.body.txDate)).toMatch(/^2026-10-01/);
      expect(await soldCount(w, s)).toBe(2);
      const recorded = await w.q(`SELECT bale_id FROM factory_pos_sale_bales WHERE sale_id = $1`, [s.saleId]);
      expect(recorded).toHaveLength(2);
      const daybook = await w.q<{ tx_type: string; description: string; amount_currency: string }>(
        `SELECT tx_type, description, amount_currency::text FROM factory_daybook_entries
          WHERE reference_table = 'factory_pos_sales' AND reference_id = $1 ORDER BY tx_type, id`,
        [s.saleId]
      );
      const [{ sale_number: number }] = await w.q(`SELECT sale_number FROM factory_pos_sales WHERE id = $1`, [
        s.saleId,
      ]);
      expect(daybook).toEqual([
        { tx_type: "BALE_SALE", description: `Factory POS Sale ${number} – Walk-in`, amount_currency: "110.00" },
        { tx_type: "POS_EXPENSE", description: `Deduction – POS ${number} (Walk-in)`, amount_currency: "1.50" },
        { tx_type: "POS_EXPENSE", description: `Porter – POS ${number} (Walk-in)`, amount_currency: "2.00" },
      ]);

      // Back to one line with no expenses: the expense rows go and a bale returns.
      const back = await edit(w, s.saleId, { locationId: w.locationId, cashAccountId: s.cash, items: [s.line(1)] });
      expect(back.status).toBe(200);
      expect(back.body.expensesJson).toBeNull();
      expect(await soldCount(w, s)).toBe(1);
    }));

  it("records a credit edit's sale and deposit against the customer", () =>
    withFactoryWorld(async (w) => {
      const s = await world(w);
      const res = await edit(w, s.saleId, {
        locationId: w.locationId,
        cashAccountId: s.cash,
        customerId: String(s.customer),
        paymentType: "CREDIT",
        depositAmount: "20",
        txDate: "2026-10-05",
        items: [s.line(1, "60")],
      });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const balances = await w.q(
        `SELECT reference_type, debit_amount::text AS debit, credit_amount::text AS credit, balance::text, description
           FROM customer_balances WHERE reference_id = $1 ORDER BY id`,
        [s.saleId]
      );
      expect(balances).toEqual([
        expect.objectContaining({ reference_type: "FACTORY_POS_SALE", debit: "60.00", balance: "60.00" }),
        expect.objectContaining({ reference_type: "FACTORY_POS_DEPOSIT", credit: "20.00", balance: "40.00" }),
      ]);
      expect(balances[0].description).toMatch(/\(edited\)$/);
      const [daybook] = await w.q(
        `SELECT description, tx_date::text FROM factory_daybook_entries
          WHERE reference_table = 'factory_pos_sales' AND reference_id = $1 AND tx_type = 'BALE_SALE'`,
        [s.saleId]
      );
      expect(daybook.description).toMatch(/ \[CREDIT\]$/);
      expect(daybook.tx_date).toBe("2026-10-05");
    }));

  it("gives back a pre-record sale's most recent SOLD bales at its old location", () =>
    withFactoryWorld(async (w) => {
      const s = await world(w);
      // A sale from before the bale record: drop the record, then edit to an item without a product.
      await w.q(`DELETE FROM factory_pos_sale_bales WHERE sale_id = $1`, [s.saleId]);
      const res = await edit(w, s.saleId, {
        locationId: w.locationId,
        cashAccountId: s.cash,
        items: [{ productName: "Loose", quantity: 1, unitPrice: "10" }],
      });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(await soldCount(w, s)).toBe(0);
    }));
});
