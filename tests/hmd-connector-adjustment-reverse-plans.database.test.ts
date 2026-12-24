import { describe, expect, it } from "vitest";
import { planAdjustmentReverse } from "../server/services/hmdConnector/stockAdjustmentPlans";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld, type ReportWorld } from "./helpers/reportCaseWorld";

const today = () => new Date().toISOString().slice(0, 10);

/** A posted adjustment of two items; the yard holds 10 of each worth 50. */
async function adjustment(w: ReportWorld, type = "Production", quantities = [4, 2]) {
  const insert = rowInserter(w.one);
  const items: number[] = [];
  for (const name of ["Shirts", "Shoes"]) {
    const id = await insert("stock_items", { company_id: w.companyId, code: `${w.tag}${name}`, name, uom: "KG" });
    items.push(id);
    await insert("inventory", {
      company_id: w.companyId,
      location_id: w.locationId,
      stock_item_id: id,
      quantity: 10,
      average_rate: 5,
      total_value: 50,
    });
  }
  const voucherId = await w.voucher(type, "2026-01-10");
  const adjustmentId = await insert("stock_adjustment_vouchers", {
    voucher_id: voucherId,
    location_id: w.locationId,
    adjustment_type: type,
  });
  for (const [index, quantity] of quantities.entries())
    await insert("stock_adjustment_items", {
      adjustment_id: adjustmentId,
      stock_item_id: items[quantities.length - 1 - index],
      quantity,
      rate: 5,
      total_amount: Math.abs(quantity) * 5,
      value_moved: Math.abs(quantity) * 5,
    });
  const plan = (over: object = {}, companyId = w.companyId) =>
    planAdjustmentReverse(w.client, companyId, { voucherId, businessDate: today(), reason: "Wrong count", ...over });
  /** The refusal code after one change that is then undone. */
  const codeAfter = async (sql: string, params: unknown[] = []) => {
    await w.q("SAVEPOINT attempt");
    await w.q(sql, params);
    const answer = await plan();
    await w.q("ROLLBACK TO SAVEPOINT attempt");
    return "code" in answer ? answer.code : answer.status;
  };
  return { items, voucherId, adjustmentId, plan, codeAfter, insert };
}

describe("planning the reversal of a stock adjustment for the connector", () => {
  it("takes produced stock back out and lists items in order", async () => {
    await withReportWorld(async (w) => {
      const { items, voucherId, plan } = await adjustment(w);
      const answer = await plan();
      expect(answer).toMatchObject({
        status: "ready",
        effect: {
          companyId: w.companyId,
          stock: [
            { stockItemId: items[0], afterQuantity: "8.000", beforeValue: "50.00", afterValue: "40.00" },
            { stockItemId: items[1], afterQuantity: "6.000", beforeValue: "50.00", afterValue: "30.00" },
          ],
          originalStock: [
            { stockItemId: items[0], quantityDelta: "2.000", valueDelta: "10.00" },
            { stockItemId: items[1], quantityDelta: "4.000", valueDelta: "20.00" },
          ],
          journals: [],
          retirements: [{ voucherId }],
        },
      });
      expect(await plan()).toEqual(answer);
    });
  });

  it.each([
    ["Consumption", [3], "13.000"],
    ["Mixed", [3], "7.000"],
    ["Mixed", [-3], "13.000"],
  ])("reverses a %s line of %j", async (type, quantities, afterQuantity) => {
    await withReportWorld(async (w) => {
      const { plan } = await adjustment(w, type, quantities);
      expect(await plan()).toMatchObject({ status: "ready", effect: { stock: [{ afterQuantity }] } });
    });
  });

  it("posts what the stock moved through the inventory accounts after the changeover date", async () => {
    await withReportWorld(async (w) => {
      const { plan, voucherId } = await adjustment(w, "Consumption", [3]);
      const account = (code: string, type: string) =>
        w.one(
          "INSERT INTO ledger_accounts (company_id, code, name, account_type, sub_type) VALUES ($1, $2::varchar, $2::text, $3, NULL) RETURNING id",
          [w.companyId, code, type]
        );
      await w.q(
        `INSERT INTO gl_inventory_cutovers (company_id, status, effective_from, opening_plan) VALUES ($1, 'ACTIVE', $2, '{}')`,
        [w.companyId, "2026-01-01"]
      );
      expect(await plan()).toEqual({ status: "blocked", code: "invalid_account" });
      const stock = await account("INVENTORY", "Asset");
      expect(await plan()).toEqual({ status: "blocked", code: "invalid_account" });
      const difference = await account("INVENTORY_ADJUSTMENT", "Expense");
      expect(await plan()).toMatchObject({
        effect: {
          journals: [
            { accountId: stock, side: "debit", amount: "15.00" },
            { accountId: difference, side: "credit", amount: "15.00" },
          ],
        },
      });
      await w.q("UPDATE stock_adjustment_vouchers SET adjustment_type = 'Production' WHERE voucher_id = $1", [
        voucherId,
      ]);
      expect(await plan()).toMatchObject({
        effect: {
          journals: [
            { accountId: stock, side: "credit", amount: "15.00" },
            { accountId: difference, side: "debit", amount: "15.00" },
          ],
        },
      });
      await w.q("UPDATE gl_inventory_cutovers SET effective_from = '2999-01-01' WHERE company_id = $1", [w.companyId]);
      expect(await plan()).toMatchObject({ status: "ready", effect: { journals: [] } });
    });
  });

  it("blocks what cannot be reversed safely", async () => {
    await withReportWorld(async (w) => {
      const { plan, codeAfter, voucherId, adjustmentId, items } = await adjustment(w);
      expect(await plan({ businessDate: "2026-01-10" })).toEqual({ status: "blocked", code: "invalid_period" });
      expect(await plan({}, await w.otherCompany())).toEqual({ status: "blocked", code: "invalid_state" });
      expect(await plan({}, 2_000_000_000)).toEqual({ status: "blocked", code: "unsupported_workflow" });
      expect(
        await codeAfter("UPDATE companies SET company_type = 'supplier_partner' WHERE id = $1", [w.companyId])
      ).toBe("unsupported_workflow");
      const voucher = (statement: string) => codeAfter(statement, [voucherId]);
      expect(await voucher("UPDATE vouchers SET deleted_at = now() WHERE id = $1")).toBe("invalid_state");
      expect(await voucher("UPDATE vouchers SET optional = true WHERE id = $1")).toBe("invalid_state");
      expect(await voucher("UPDATE vouchers SET voucher_type = 'Journal' WHERE id = $1")).toBe("invalid_state");
      expect(await voucher("UPDATE vouchers SET source_module = 'ERP_MANAGEMENT_REVERSAL' WHERE id = $1")).toBe(
        "invalid_state"
      );
      const line = (statement: string) => codeAfter(statement, [adjustmentId, items[0]]);
      expect(
        await line(
          "UPDATE stock_adjustment_items SET value_moved = NULL WHERE adjustment_id = $1 AND stock_item_id = $2"
        )
      ).toBe("unverified_valuation");
      expect(
        await line("UPDATE stock_adjustment_items SET quantity = 11 WHERE adjustment_id = $1 AND stock_item_id = $2")
      ).toBe("dependent_movements");
      expect(
        await line("UPDATE stock_adjustment_items SET value_moved = 51 WHERE adjustment_id = $1 AND stock_item_id = $2")
      ).toBe("dependent_movements");
      expect(
        await codeAfter("UPDATE stock_adjustment_items SET stock_item_id = $2 WHERE adjustment_id = $1", [
          adjustmentId,
          items[0],
        ])
      ).toBe("invalid_state");
      expect(await codeAfter("DELETE FROM stock_adjustment_items WHERE adjustment_id = $1", [adjustmentId])).toBe(
        "invalid_state"
      );
      expect(await codeAfter("DELETE FROM inventory WHERE company_id = $1", [w.companyId])).toBe("dependent_movements");
      await w.q("DELETE FROM stock_adjustment_items WHERE adjustment_id = $1", [adjustmentId]);
      expect(await codeAfter("DELETE FROM stock_adjustment_vouchers WHERE id = $1", [adjustmentId])).toBe(
        "invalid_state"
      );
    });
  });
});
