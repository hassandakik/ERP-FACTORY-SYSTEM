/** Finished-goods ledger, lost bales, planned containers, item lists and quick corrections, container removal, late charges, and an order's papers and charges. */
import Decimal from "decimal.js";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { vouchers } from "../shared/schema";
import { syncFactoryChargeVoucherEditTx } from "../server/services/vouchers/transfer/factoryChargeVoucherSync";

const bale = (w: FactoryWorld, reference: string, status: string, more = { article: "SHOE", kg: 40 }) =>
  w.one(
    `INSERT INTO factory_bales (company_id, reference_number, status, quantity, weight_kg, article_code, product_name, erp_location_id)
     VALUES ($1, $2, $3, 1, $4, $5, 'Shoes', $6) RETURNING id`,
    [w.companyId, reference, status, more.kg, more.article, w.locationId]
  );

const order = async (w: FactoryWorld, status: string) => {
  const customer = await w.one(
    `INSERT INTO customers (company_id, legal_name, code) VALUES ($1, 'Rosa', $2) RETURNING id`,
    [w.companyId, `${w.tag}R`]
  );
  const id = await w.one(
    `INSERT INTO customer_orders (company_id, customer_id, order_date, status, location_id, invoice_number) VALUES ($1, $2, '2026-05-04', $3, $4, $5) RETURNING id`,
    [w.companyId, customer, status, w.locationId, `INV-${w.tag}`]
  );
  return { customer, id };
};

const otherCompany = (w: FactoryWorld) =>
  w.one(
    `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1, 'Other', 'erp', 'USD') RETURNING id`,
    [`${w.tag}X`]
  );

describe("the bale ledger", () => {
  it("totals bales by where they are, and lists the bales behind each total", () =>
    withFactoryWorld(async (w) => {
      const first = await bale(w, "A1", "IN_STOCK");
      await bale(w, "A2", "IN_STOCK", { article: "SHOE", kg: 35 });
      await bale(w, "W1", "IN_STOCK", { article: "HMD16-1", kg: 10 });
      await bale(w, "S1", "SOLD");
      const loaded = await bale(w, "L1", "IN_STOCK");
      const { id } = await order(w, "LOADING");
      await w.q(
        `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, weight, price_used, location_id) VALUES ($1, $2, 'L1', 40, 0, $3)`,
        [id, loaded, w.locationId]
      );
      const ledger = await w.agent.get("/api/factory/bale-ledger");
      expect(ledger.status, ledger.text).toBe(200);
      const text = JSON.stringify(ledger.body);
      expect(text).toContain('"baleCount":2,"totalWeightKg":75');
      const details = (query: object) => w.agent.get("/api/factory/bale-ledger/details").query(query);
      const refs = async (section: string) =>
        (await details({ section })).body.baleDetails.map((row: { ref: string; weightKg: number }) => [
          row.ref,
          row.weightKg,
        ]);
      expect(await refs("currentStock")).toEqual([
        ["A1", 40],
        ["A2", 35],
      ]);
      expect(await refs("wasteStock")).toEqual([["W1", 10]]);
      expect(await refs("sold")).toEqual([["S1", 40]]);
      expect(await refs("pendingLoading")).toEqual([["L1", 40]]);
      expect((await details({ section: "currentStock", productId: first + 1000000 })).body.baleDetails).toEqual([]);
      expect((await details({ section: "attic" })).body.message).toBe("Invalid section");
      expect((await details({ section: "sold", productId: "-3" })).body.message).toBe("Invalid productId");
    }));

  it("shows lost bales with the place they were last in, and the places a found bale can go", () =>
    withFactoryWorld(async (w) => {
      const lost = await bale(w, "GONE", "LOST");
      await bale(w, "HERE", "IN_STOCK");
      const list = (more: object = {}) =>
        w.agent.get("/api/factory/ref-stock-transfers/lost").query({ expectedCompanyId: w.companyId, ...more });
      const shown = await list();
      expect(shown.status, shown.text).toBe(200);
      expect(shown.body).toMatchObject({
        rows: [{ baleId: lost, reference: "GONE", status: "LOST", locationId: w.locationId }],
        nextAfterId: null,
      });
      expect((await list({ afterId: lost })).body.rows).toEqual([]);
      const places = await w.agent
        .get("/api/factory/bales/lookup/stock-actions/options")
        .query({ expectedCompanyId: w.companyId });
      expect(places.status, places.text).toBe(200);
      expect(places.body.map((row: { id: number }) => row.id)).toEqual([w.locationId]);
    }));

  it("lets go of planned bales by code, but not from an unknown or locked container", () =>
    withFactoryWorld(async (w) => {
      const plan = await w.one(
        `INSERT INTO factory_container_plans (company_id, name, capacity_bales) VALUES ($1, 'May', 100) RETURNING id`,
        [w.companyId]
      );
      const box = await w.one(
        `INSERT INTO factory_container_plan_containers (company_id, plan_id, name, position, capacity_bales) VALUES ($1, $2, 'Box 1', 0, 100) RETURNING id`,
        [w.companyId, plan]
      );
      for (const code of ["B1", "B2"])
        await w.q(
          `INSERT INTO factory_container_plan_bales (company_id, plan_id, plan_container_id, bale_id, bale_code, reference_number, article_code, product_name)
           VALUES ($1, $2, $3, $4, $5::text, $5::text, 'SHOE', 'Shoes')`,
          [w.companyId, plan, box, await bale(w, code, "IN_STOCK"), code]
        );
      const release = (body: object, planId = plan, container: number | string = box) =>
        w.agent.delete(`/api/factory/v5/container-plans/${planId}/containers/${container}/bales`).send(body);
      expect((await release({ baleCodes: ["b1"] }, plan, "x")).body.message).toBe("Invalid plan or container id");
      expect((await release({})).body.message).toBe("Select at least one bale to release");
      expect((await release({ all: true }, 999999999)).body.message).toBe("Container plan not found");
      expect((await release({ all: true }, plan, 999999999)).body.message).toBe("Container not found in this plan");
      expect((await release({ baleCodes: ["b1"] })).status).toBe(200);
      expect(
        await w.q(`SELECT bale_code AS code FROM factory_container_plan_bales WHERE plan_id = $1`, [plan])
      ).toEqual([{ code: "B2" }]);
      await w.q(`UPDATE factory_container_plan_containers SET is_locked = true WHERE id = $1`, [box]);
      expect((await release({ all: true })).status).toBe(409);
    }));
});

describe("stock items", () => {
  it("are listed by words, group, grade, category, state and column values", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
      const named = (table: string) => rowInserter(w.one)(table, { company_id: w.companyId, name: "Fine" });
      const [group, grade, category] = [
        await w.one(`INSERT INTO stock_groups (company_id, name, code) VALUES ($1, 'Shoes', $2) RETURNING id`, [
          w.companyId,
          `${w.tag}G`,
        ]),
        await named("stock_grades"),
        await named("stock_categories"),
      ];
      const add = (code: string, active: boolean, graded: boolean) =>
        w.q(
          `INSERT INTO stock_items (company_id, code, name, uom, active, stock_group_id, grade_id, category_id) VALUES ($1, $2::text, $2::text, 'PCS', $3, $4, $5, $6)`,
          [
            w.companyId,
            `${w.tag}${code}`,
            active,
            graded ? group : null,
            graded ? grade : null,
            graded ? category : null,
          ]
        );
      await add("BOOT", true, true);
      await add("BAG", false, false);
      const codes = async (query: object) => {
        const res = await w.agent.get("/api/stock-items").query({ page: 1, ...query });
        expect(res.status, res.text).toBe(200);
        return res.body.data.map((row: { code: string }) => row.code.slice(w.tag.length)).sort();
      };
      expect(await codes({})).toEqual(["BAG", "BOOT"]);
      expect(await codes({ search: "boo" })).toEqual(["BOOT"]);
      expect(await codes({ stockGroupId: group })).toEqual(["BOOT"]);
      expect(await codes({ gradeId: grade, categoryId: category })).toEqual(["BOOT"]);
      expect(await codes({ gradeId: "none", categoryId: "none" })).toEqual(["BAG"]);
      expect(await codes({ active: "true" })).toEqual(["BOOT"]);
      expect(await codes({ active: "false" })).toEqual(["BAG"]);
      const column = (query: object) => w.agent.get("/api/stock-items").query({ page: 1, ...query });
      expect((await column({ headerField: "price" })).body.message).toBe("Invalid stock item column");
      expect((await column({ headerField: "name", headerOffset: "-1" })).body.message).toBe(
        "Invalid column value search"
      );
      expect((await column({ headerFilters: "{" })).body.message).toBe("Invalid stock item column filters");
      const values = await column({ headerField: "name", headerSearch: "bag" });
      expect(values.status, values.text).toBe(200);
      expect(values.text).toContain(`${w.tag}BAG`);
      expect(values.text).not.toContain(`${w.tag}BOOT`);
    }));

  it("are corrected on the spot, never below zero, from another company or in a partner company", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
      const other = await otherCompany(w);
      const item = (company: number, code: string) =>
        w.one(
          `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2::text, $2::text, 'PCS') RETURNING id`,
          [company, `${w.tag}${code}`]
        );
      const [boot, foreign] = [await item(w.companyId, "BOOT"), await item(other, "BOOT")];
      const adjust = (body: object) =>
        w.agent
          .post("/api/inventory/quick-adjust")
          .send({ stockItemId: boot, locationId: w.locationId, quantity: 5, type: "add", ...body });
      const added = await adjust({});
      expect(added.status, added.text).toBe(200);
      const stock = () =>
        w.q(`SELECT quantity::float AS quantity FROM inventory WHERE stock_item_id = $1 AND location_id = $2`, [
          boot,
          w.locationId,
        ]);
      expect(await stock()).toEqual([{ quantity: 5 }]);
      expect((await adjust({ type: "subtract", quantity: 9 })).status).toBe(400);
      expect((await adjust({ stockItemId: foreign })).body.message).toBe("Stock item belongs to a different company");
      expect((await adjust({ stockItemId: 999999999 })).status).toBe(404);
      await w.q(`UPDATE companies SET company_type = 'supplier_partner' WHERE id = $1`, [w.companyId]);
      expect((await adjust({ quantity: 6 })).status).toBe(403);
      expect(await stock()).toEqual([{ quantity: 5 }]);
    }));
});

describe("a shipped container", () => {
  it("can be removed by its own company with an audit row", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
      const supplier = await w.one(
        `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Mill', 'a@b.c') RETURNING id`,
        [w.companyId, `${w.tag}M`]
      );
      const id = await w.one(
        `INSERT INTO containers (company_id, container_number, supplier_id, import_date) VALUES ($1, $2, $3, '2026-05-01') RETURNING id`,
        [w.companyId, `${w.tag}C`, supplier]
      );
      expect((await w.agent.delete("/api/containers/999999999")).status).toBe(404);
      const gone = await w.agent.delete(`/api/containers/${id}`);
      expect(gone.status, gone.text).toBe(200);
      expect(
        await w.q(`SELECT action FROM audit_log WHERE table_name = 'containers' AND record_id = $1`, [id])
      ).toEqual([{ action: "delete" }]);
      expect((await w.agent.delete(`/api/containers/${id}`)).status).toBe(404);
    }));

  it("takes a late charge back once, and rebuilds the rate of a charge that never saved it", () =>
    withFactoryWorld(async (w) => {
      const supplier = await w.one(
        `INSERT INTO factory_suppliers (company_id, name, is_active, current_raw_material_cost_per_kg_usd) VALUES ($1, 'Mill', true, 2) RETURNING id`,
        [w.companyId]
      );
      const container = await w.one(
        `INSERT INTO factory_containers (company_id, container_number, supplier_id, currency_code, fx_rate_to_usd, fx_rate_confirmed, fx_rate_source,
           rate_per_kg, rate_per_kg_usd, total_kg, actual_received_kg, status, arrival_date, duty_status, freight, other_charges, commission_amount,
           final_payable_amount, final_payable_amount_usd)
         VALUES ($1, $2, $3, 'USD', 1, true, 'manual', 2, 2, 100, 100, 'OFFLOADED', '2026-06-08', 'NONE', 0, 0, 0, 200, 200) RETURNING id`,
        [w.companyId, `${w.tag}C`, supplier]
      );
      await w.q(
        `INSERT INTO factory_raw_stock (company_id, container_id, received_kg, used_kg, cost_per_kg, cost_per_kg_usd) VALUES ($1, $2, 100, 0, 2, 2)`,
        [w.companyId, container]
      );
      const ledger = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type, active) VALUES ($1, $2, 'Offload', 'Expense', true) RETURNING id`,
        [w.companyId, `${w.tag}O`]
      );
      const base = `/api/factory/containers/${container}/post-offload-charges`;
      const made = await w.agent
        .post(base)
        .send({ txDate: "2026-06-10", charges: [{ description: "Forklift", amount: "20", ledgerAccountId: ledger }] });
      expect(made.status, made.text).toBeLessThan(300);
      const [charge] = await w.q<{ id: number; version: number }>(
        `SELECT id, version FROM factory_offload_additional_charges WHERE container_id = $1`,
        [container]
      );
      const rate = async () =>
        (
          await w.q<{ rate: number }>(
            `SELECT current_raw_material_cost_per_kg_usd::float AS rate FROM factory_suppliers WHERE id = $1`,
            [supplier]
          )
        )[0].rate;
      expect(await rate()).toBe(2.2);
      const rebuild = (body: object) => w.agent.patch(`${base}/${charge.id}/legacy-rebuild`).send(body);
      expect((await rebuild({ legacyBaselineRate: "0" })).status).toBe(400);
      expect((await rebuild({ legacyBaselineRate: "1.5" })).body.message).toContain(
        "already has a supplier-rate snapshot"
      );
      await w.q(
        `UPDATE factory_offload_additional_charges SET supplier_locked_rate_before = NULL, created_at = '2030-01-01' WHERE id = $1`,
        [charge.id]
      );
      expect((await rebuild({ legacyBaselineRate: "1.5", expectedVersion: 99 })).status).toBe(409);
      const rebuilt = await rebuild({ legacyBaselineRate: "1.5" });
      expect(rebuilt.status, rebuilt.text).toBe(200);
      expect(Number(rebuilt.body.supplierLockedRateNewExact)).toBe(1.7); // 1.5 plus 20 USD over 100 kg
      const undo = (body: object) => w.agent.delete(`${base}/${charge.id}`).send(body);
      expect((await undo({ expectedVersion: 99 })).status).toBe(409);
      const undone = await undo({ expectedVersion: charge.version + 1, undoDate: "2026-06-12" });
      expect(undone.status, undone.text).toBe(200);
      expect(Number(undone.body.supplierLockedRateAfter)).toBe(2); // the 20 USD over 100 kg is taken off again
      expect((await undo({ undoDate: "2026-06-13" })).body).toMatchObject({ alreadyUndone: true, chargeId: charge.id });
    }));
});

describe("a customer's loading order", () => {
  it("prints to PDF with a log entry, and follows an edited charge voucher into the customer's balance", () =>
    withFactoryWorld(async (w) => {
      const { customer, id } = await order(w, "FINALIZED");
      const charge = await w.one(
        `INSERT INTO customer_order_charges (order_id, name, amount) VALUES ($1, 'Freight', 10) RETURNING id`,
        [id]
      );
      await w.q(
        `INSERT INTO customer_balances (company_id, customer_id, transaction_date, transaction_type, reference_type, reference_id, debit_amount, balance)
         VALUES ($1, $2, '2026-05-04', 'INVOICE', 'INVOICE', $3, 10, 10)`,
        [w.companyId, customer, id]
      );
      const pdf = await w.agent.get(`/api/factory/customer-orders/${id}/export-pdf`);
      expect(pdf.status, pdf.text).toBe(200);
      expect(pdf.headers["content-type"]).toBe("application/pdf");
      expect(pdf.body.subarray(0, 5).toString()).toBe("%PDF-");
      expect((await w.agent.get("/api/factory/customer-orders/999999999/export-pdf")).status).toBe(404);
      const exports = await w.q(
        `SELECT 1 FROM audit_log WHERE company_id = $1 AND record_id = $2 AND action = 'export'`,
        [w.companyId, id]
      );
      expect(exports).toHaveLength(1);

      const saved = await w.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, source_module) VALUES ($1, $2, 'Journal', '2026-05-04', 10, 'FACTORY') RETURNING id`,
        [w.companyId, `CHARGE-X-${charge}-1`]
      );
      const [voucher] = await db.select().from(vouchers).where(eq(vouchers.id, saved));
      const edit = (more: object = {}) =>
        db.transaction((tx) =>
          syncFactoryChargeVoucherEditTx(tx, {
            companyId: w.companyId,
            voucher: { ...voucher, ...more },
            description: " Sea freight ",
            newAmount: new Decimal("12.5"),
          })
        );
      const state = () =>
        w.q(
          `SELECT c.name, c.amount::float AS amount, b.balance::float AS balance FROM customer_order_charges c JOIN customer_balances b ON b.reference_id = c.order_id WHERE c.id = $1`,
          [charge]
        );
      await edit({ sourceModule: null });
      await edit({ voucherNumber: "CHARGE-X-999999999-1" });
      expect(await state()).toEqual([{ name: "Freight", amount: 10, balance: 10 }]);
      await edit();
      expect(await state()).toEqual([{ name: "Sea freight", amount: 12.5, balance: 12.5 }]);
    }));

  it("is emptied only while loading, and an empty one stays empty", () =>
    withFactoryWorld(async (w) => {
      const { id } = await order(w, "LOADING");
      const loaded = await bale(w, "L1", "IN_STOCK");
      await w.q(
        `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, weight, price_used, location_id) VALUES ($1, $2, 'L1', 40, 0, $3)`,
        [id, loaded, w.locationId]
      );
      const empty = (which = id) => w.agent.post(`/api/factory/customer-orders/${which}/bales/empty`).send({});
      const first = await empty();
      expect(first.status, first.text).toBe(200);
      expect(first.body).toMatchObject({ message: "Container emptied and bales returned to stock", removed: 1 });
      expect(
        await w.q(`SELECT reference_number AS ref FROM customer_order_bale_removals WHERE order_id = $1`, [id])
      ).toEqual([{ ref: "L1" }]);
      expect((await empty(999999999)).status).toBe(404);
      await w.q(`UPDATE customer_orders SET status = 'FINALIZED' WHERE id = $1`, [id]);
      expect((await empty()).body.message).toContain(
        "only empty a container while the loading order is in DRAFT or LOADING"
      );
    }));
});
