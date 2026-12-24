/** Sales by place, stock movements, the MHD comparison and the factory's activity list. */
import { describe, expect, it } from "vitest";
import { rowInserter } from "./helpers/insertRow";
import { secondCompany } from "./helpers/itemMarketFixture";
import { withReportWorld, type ReportWorld } from "./helpers/reportCaseWorld";

const RANGE = { startDate: "2026-02-01", endDate: "2026-02-28" };

const erp = (work: (w: ReportWorld) => Promise<void>) =>
  withReportWorld(async (w) => {
    await w.q("UPDATE companies SET company_type='erp' WHERE id=$1", [w.companyId]);
    await work(w);
  });

function goods(w: ReportWorld) {
  const insert = rowInserter(w.one);
  const item = (code: string, over: Record<string, unknown> = {}) =>
    insert("stock_items", { company_id: w.companyId, code, name: `${code} rags`, uom: "KG", ...over });
  const place = (name: string) => insert("locations", { company_id: w.companyId, code: `${w.tag}${name}`, name });
  const document = async (type: string, day: string, over: Record<string, unknown> = {}) => {
    const id = await w.voucher(type, day);
    for (const [column, value] of Object.entries(over))
      await w.q(`UPDATE vouchers SET ${column}=$2 WHERE id=$1`, [id, value]);
    return id;
  };
  const sell = async (
    stock: number,
    quantity: number,
    total: number,
    over: Record<string, unknown>,
    day = "2026-02-10"
  ) => {
    const id = await document("Sales", day, { location_id: w.locationId, total_amount: total, ...over });
    await insert("sales_items", {
      voucher_id: id,
      stock_item_id: stock,
      quantity,
      cost_price: 1,
      selling_price: total / quantity,
      total_sales: total,
      total_cost: quantity,
      profit: total - quantity,
    });
    return id;
  };
  return { insert, item, place, document, sell };
}

describe("sales by place", () => {
  it("adds the Kwacha and CFA really taken and counts sales whose local amount is unknown", () =>
    erp(async (w) => {
      const { insert, item, sell } = goods(w);
      const rags = await item("R");
      const cash = await w.ledger("Till", "Cash");
      const posted = await sell(rags, 2, 10, { currency: "ZMW", exchange_rate: 20 });
      await insert("voucher_entries", {
        voucher_id: posted,
        ledger_account_id: cash,
        debit_amount: 10,
        credit_amount: 0,
        transaction_currency: "ZMW",
        transaction_debit_amount: 255.5,
        transaction_credit_amount: 0,
        base_debit_amount: 10,
        base_credit_amount: 0,
        historical_exchange_rate: 25.55,
        rate_convention: "TRANSACTION_PER_BASE",
      });
      await sell(rags, 1, 4, { currency: "ZMW", exchange_rate: 25 });
      await sell(rags, 1, 3, { currency: "CFA", exchange_rate: 600.4 });
      await sell(rags, 1, 7, { currency: "ZMW", exchange_rate: null });
      await sell(rags, 1, 5, { currency: "USD" });
      await sell(rags, 1, 6, { currency: "USD", is_credit_sale: true });
      await sell(rags, 1, 99, { currency: "USD" }, "2026-03-10");
      const res = await w.agent.get("/api/financial/sales").query(RANGE);
      expect(res.status, res.text).toBe(200);
      const yard = res.body.find((row: { locationId: number }) => row.locationId === w.locationId);
      expect(Number(yard.totalSales)).toBe(29);
      expect(yard.nativeSales).toEqual({
        ZMW: { amount: "355.5", usdCovered: "14" },
        CFA: { amount: "1801", usdCovered: "3" },
      });
      expect(yard.unresolvedLocalSales).toEqual({ ZMW: 1 });
      expect(yard.usdSales).toEqual({ ZMW: { "3": 1, "5": 1 }, CFA: { "10": 1, "4": 1, "7": 1, "5": 1 } });
      const credit = res.body.find((row: { locationId: number }) => row.locationId === -1);
      expect([Number(credit.totalSales), credit.usdSales]).toEqual([6, { ZMW: { "6": 1 }, CFA: { "6": 1 } }]);
    }));
});

describe("stock movements", () => {
  it("signs transfers and adjustments and follows the filters", () =>
    erp(async (w) => {
      const { insert, item, place, document } = goods(w);
      const group = await insert("stock_groups", { company_id: w.companyId, code: `${w.tag}G`, name: "Summer" });
      const rags = await item("R", { stock_group_id: group });
      const coats = await item("C");
      const shop = await place("Shop");
      const transfer = await insert("stock_transfer_vouchers", {
        voucher_id: await document("Stock Transfer", "2026-02-05"),
        destination_location_id: shop,
      });
      await insert("stock_transfer_items", {
        transfer_id: transfer,
        stock_item_id: rags,
        source_location_id: w.locationId,
        quantity: 3,
        rate: 2,
        total_amount: 6,
      });
      const adjust = async (type: string, day: string, quantity: number, stock = coats) =>
        insert("stock_adjustment_items", {
          adjustment_id: await insert("stock_adjustment_vouchers", {
            voucher_id: await document("Stock Adjustment", day),
            location_id: w.locationId,
            adjustment_type: type,
          }),
          stock_item_id: stock,
          quantity,
          rate: 1.5,
          total_amount: quantity * 1.5,
        });
      await adjust("Production", "2026-02-06", 4);
      await adjust("Consumption", "2026-02-07", 2);
      await adjust("Mixed", "2026-02-08", -1);
      await adjust("Mixed", "2026-02-09", 5);
      await adjust("Production", "2026-04-01", 9);

      const url = "/api/reports/stock-in-sales/movements";
      const ask = async (query: Record<string, unknown> = {}) => {
        const res = await w.agent.get(url).query({ ...RANGE, ...query });
        expect(res.status, res.text).toBe(200);
        return res.body.rows.map((row: Record<string, unknown>) => [
          row.activityDate,
          row.movementType,
          row.stockItemCode,
          row.quantity,
          row.value,
        ]);
      };
      const out = ["2026-02-05", "Transfer Out", "R", -3, -6];
      const into = ["2026-02-05", "Transfer In", "R", 3, 6];
      expect(await ask()).toEqual([
        ["2026-02-09", "Adjustment", "C", 5, 7.5],
        ["2026-02-08", "Adjustment", "C", -1, -1.5],
        ["2026-02-07", "Adjustment", "C", -2, -3],
        ["2026-02-06", "Adjustment", "C", 4, 6],
        into,
        out,
      ]);
      expect(await ask({ locationIds: shop })).toEqual([into]);
      expect(await ask({ locationIds: w.locationId, stockGroupIds: group })).toEqual([out]);
      expect(await ask({ search: "summer" })).toEqual([into, out]);
      const wrong = await w.agent.get(url).query({ startDate: "2026-03-01", endDate: "2026-02-01" });
      expect([wrong.status, wrong.body.message]).toEqual([400, "Start date cannot be after end date"]);
      expect((await w.agent.get(url).query({ startDate: "soon" })).body.message).toBe(
        "Invalid inventory movement filters"
      );
    }));
});

describe("the factory activity list", () => {
  it("hides money rows whose worker payment or batch is gone and keeps plain notes", () =>
    withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      const worker = await insert("factory_workers", { company_id: w.companyId, full_name: "Ana" });
      const payroll = await insert("factory_payrolls", {
        company_id: w.companyId,
        worker_id: worker,
        period_start: "2026-02-01",
        period_end: "2026-02-28",
      });
      const row = (type: string, description: string, reference_id: number | null = null) =>
        insert("factory_daybook_entries", {
          company_id: w.companyId,
          tx_date: "2026-02-10",
          tx_type: type,
          description,
          amount_usd: 5,
          amount_currency: 5,
          reference_id,
        });
      await row("PAYROLL_PAYMENT", "live wage", payroll);
      await row("PAYROLL_PAYMENT", "deleted wage", 2_000_000_000);
      await row("PAYROLL_PAYMENT", "old wage without a source");
      await row("ADVANCE_GIVEN", "advance without a source");
      await row("INVOICE", "deleted invoice", 2_000_000_000);
      await row("BALE_NOTE", "note");
      const res = await w.agent.get("/api/factory/daybook").query(RANGE);
      expect(res.status, res.text).toBe(200);
      const list: { description: string }[] = res.body.rows ?? res.body;
      expect(list.map((entry) => entry.description).sort()).toEqual(["live wage", "note", "old wage without a source"]);
    }));
});

describe("the MHD comparison", () => {
  it("links an item to another company's item by code or alias and shows how it sold", () =>
    erp(async (w) => {
      const { insert, item, sell } = goods(w);
      const other = await secondCompany(w, "Admin");
      const [{ id: yard }] = await w.q<{ id: number }>("SELECT id FROM locations WHERE company_id=$1", [other]);
      const held = async (company: number, stock: number, location: number, quantity: number) =>
        insert("inventory", {
          company_id: company,
          stock_item_id: stock,
          location_id: location,
          quantity,
          total_value: 1,
        });
      const rags = await item("R");
      const twin = await item("OLD-R", { company_id: other });
      const lonely = await item("X");
      await held(w.companyId, rags, w.locationId, 7);
      await held(w.companyId, lonely, w.locationId, 1);
      await held(other, twin, yard, 4);
      await insert("stock_item_code_aliases", { company_id: other, stock_item_id: twin, alias_code: " r " });
      await sell(rags, 2, 10, {});
      await sell(rags, 1, 7, {});
      const res = await w.agent
        .get("/api/reports/item-market-analysis")
        .query({ ...RANGE, projection: "mhd", companyIds: `${w.companyId},${other}` });
      expect(res.status, res.text).toBe(200);
      expect(res.body.items).toEqual({
        [rags]: { [w.companyId]: rags, [other]: twin },
        [lonely]: { [w.companyId]: lonely },
      });
      expect(res.body.sourceCodes).toEqual({ [rags]: ["R"], [lonely]: ["X"] });
      expect(res.body.performance[rags]).toMatchObject({ stock: 7, sold: 3, low: 5, high: 7, revenue: 17 });
      expect(res.body.performance[twin]).toMatchObject({ stock: 4, sold: 0 });
    }));
});
