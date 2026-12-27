/** Stock and money faults the coverage tests brought to light, each with the case that used to go wrong. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { utcToday } from "../server/lib/dateUtils";
import { planQuickAdjustmentCoreTx } from "../server/services/inventory/inventoryQuickAdjustCore";
import { replayAuthorizationContext } from "../server/services/accounting/shared/replayAuthorizationContext";
import { updateStockAdjustmentItem, updateStockTransferItem } from "../server/storage/stock-ops/cost-prices";
import { stockRows } from "./helpers/money99bStock";
import { containerWorld, tenBales } from "./helpers/money99CContainer";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ok } from "./helpers/routeReplies";

const erp = (work: (w: FactoryWorld) => Promise<void>) => withFactoryWorld(work, { companyType: "erp" });

describe("a container with an item whose order lines net below zero", () => {
  it("is offloaded, suspended, restored and undone, and the item's stock follows each step", () =>
    withFactoryWorld(async (w) => {
      const c = await containerWorld(w);
      const { containerId, poId } = await tenBales(c);
      const returned = await c.stockItem("RETURNED");
      await c.line(poId, -2, 30, returned);
      await c.insert("inventory", {
        company_id: w.companyId,
        location_id: w.locationId,
        stock_item_id: returned,
        quantity: 5,
        average_rate: 30,
        total_value: 150,
      });
      const { offload } = await c.offload(containerId);
      const taken = { quantity: 3, value: 90 };
      const held = { quantity: 5, value: 150 };
      const none = { quantity: 0, value: 0 };
      expect([await c.stock(), await c.stock(returned)]).toEqual([{ quantity: 10, value: 600 }, taken]);
      const recorded = async () =>
        (
          await w.q<{ total: string }>(
            "SELECT COALESCE(SUM(quantity_delta), 0) AS total FROM canonical_stock_movements WHERE company_id=$1 AND stock_item_id=$2",
            [w.companyId, returned]
          )
        ).map((row) => Number(row.total));
      expect(await recorded()).toEqual([-2]);

      const toggle = async (optional: boolean) => {
        const res = await w.agent.post(`/api/offloads/${offload.id}/toggle-optional`).send({ optional });
        expect(res.status, res.text).toBe(200);
      };
      await toggle(true);
      expect([await c.stock(), await c.stock(returned), await recorded()]).toEqual([none, held, [0]]);
      await toggle(false);
      expect([await c.stock(returned), await recorded()]).toEqual([taken, [-2]]);

      const undone = await w.agent.post(`/api/containers/${containerId}/reverse-offload`).send({});
      expect(undone.status, undone.text).toBe(200);
      expect([await c.stock(), await c.stock(returned), await recorded()]).toEqual([none, held, [0]]);
    }));
});

describe("the monthly stock reports", () => {
  it("count a consumption saved with a positive quantity as stock out, and leave drafts out", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const shirts = await s.item("Shirts");
      const line = { item: shirts, quantity: "4", rate: "5", total: "20" };
      await s.adjustment("Consumption", line, { voucher_date: "2026-06-04" });
      await s.insert("credit_note_items", {
        voucher_id: await s.voucher("Credit Note", { voucher_date: "2026-06-05", optional: true }),
        location_id: w.locationId,
        stock_item_id: shirts,
        quantity: "2",
        rate: "9",
        total_value: "18",
        inventory_cost: "5",
      });
      const june = { inwardQty: 0, inwardValue: 0, outwardQty: 4, outwardValue: 20 };
      const place = `/api/locations/${w.locationId}/stock-items/${shirts}`;
      for (const url of [`/api/stock-items/${shirts}/monthly-summary`, `${place}/monthly-summary`])
        expect((await ok(w, "get", `${url}?year=2026`)).monthlyData[5]).toMatchObject(june);
      const detail = await ok(w, "get", `${place}/monthly-detail?year=2026&month=6`);
      expect(JSON.stringify(detail)).toContain("Adjustment (Consumption)");
      expect(JSON.stringify(detail)).not.toContain('"Credit Note"');
    }));
});

describe("refusals", () => {
  it("a quick adjustment of zero or of no real number is not a ready plan", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const stockItemId = await s.item("Shirts");
      for (const quantity of ["0", "Infinity"]) {
        const plan = db.transaction((tx) =>
          planQuickAdjustmentCoreTx(tx, {
            companyId: w.companyId,
            stockItemId,
            locationId: w.locationId,
            direction: "add",
            quantity,
            businessDate: utcToday(),
          })
        );
        expect(await plan).toEqual({ status: "blocked", code: "invalid_item" });
      }
    }));

  it("a draft line cannot be changed to an item of another company", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const mine = await s.item("Shirts");
      const company = await s.insert("companies", { code: `${w.tag}X`, name: `${w.tag} other`, company_type: "erp" });
      const theirs = await s.insert("stock_items", {
        company_id: company,
        code: `${w.tag}T`,
        name: "Theirs",
        uom: "PCS",
      });
      const transfer_id = await s.insert("stock_transfer_vouchers", {
        voucher_id: await s.voucher("Stock Transfer", { optional: true }),
        source_location_id: w.locationId,
        destination_location_id: w.locationId,
        inventory_applied: false,
      });
      const adjustment_id = await s.insert("stock_adjustment_vouchers", {
        voucher_id: await s.voucher("Production", { optional: true }),
        location_id: w.locationId,
        adjustment_type: "Production",
      });
      const values = { stock_item_id: mine, quantity: "3", rate: "1", total_amount: "3" };
      const moved = await s.insert("stock_transfer_items", { transfer_id, ...values });
      const made = await s.insert("stock_adjustment_items", { adjustment_id, ...values });
      const refused = { statusCode: 404, message: "Stock item not found" };
      await expect(updateStockTransferItem(moved, { stockItemId: theirs }, w.companyId)).rejects.toMatchObject(refused);
      await expect(updateStockAdjustmentItem(made, { stockItemId: theirs }, w.companyId)).rejects.toMatchObject(
        refused
      );
      expect((await updateStockTransferItem(moved, { stockItemId: mine }, w.companyId)).stockItemId).toBe(mine);
    }));
});

describe("editing a voucher that has no daybook entry yet", () => {
  it("saves the entry with the edit, and leaves nothing behind when the edit fails", () =>
    withFactoryWorld(async (w) => {
      const s = await stockRows(w);
      const voucher = await s.voucher("Payment", { voucher_date: "2026-05-04", total_amount: "100" });
      const entries = () =>
        w.q("SELECT description FROM factory_daybook_entries WHERE company_id=$1 AND reference_id=$2", [
          w.companyId,
          voucher,
        ]);
      const edit = (body: object) => w.agent.put(`/api/factory/daybook/${-voucher}`).send({ reason: "typo", ...body });
      expect((await edit({ txDate: "2026-02-31" })).status).toBeGreaterThanOrEqual(400);
      expect(await entries()).toEqual([]);
      const saved = await edit({ description: "Rent for May" });
      expect(saved.status, saved.text).toBe(200);
      expect(await entries()).toEqual([{ description: "Rent for May" }]);
    }));
});

describe("the merge history", () => {
  it("is listed, and a stock item number that is no number is still refused", () =>
    erp(async (w) => {
      expect(await ok(w, "get", "/api/stock-items/merge-logs")).toEqual([]);
      expect((await w.agent.get("/api/stock-items/abc")).status).toBe(400);
    }));
});

describe("a repeated request", () => {
  it("is recognised after the credential was checked again, and not after it was changed", () => {
    const context = (session: object) =>
      replayAuthorizationContext({ session: { userId: "u", currentRole: "Admin", ...session } });
    const first = context({ credentialVersion: 1, credentialVersionCheckedAt: 1000 });
    expect(context({ credentialVersion: 1, credentialVersionCheckedAt: 61_000 })).toEqual(first);
    expect(context({ credentialVersion: 2, credentialVersionCheckedAt: 1000 })).not.toEqual(first);
  });
});
