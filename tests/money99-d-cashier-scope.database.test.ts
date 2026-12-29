/** What a cashier may see: the goods and papers of the assigned shop, without costs, and an error instead of a gap. */
import { describe, expect, it } from "vitest";

import { registerWorkerDeductionsRoutes } from "../server/routes/payroll/worker-stats-advances/deductionsRoutes";
import { registerLocationMonthlyVoucherRoutes } from "../server/routes/stock-summary-location/monthly-vouchers";
import { posInventoryHistoryGuards } from "../server/routes/stock-summary-location/posInventoryCostBoundary";
import { registerImmutableStockTransferRevisionRoutes } from "../server/routes/vouchers/immutableStockTransferRevisionRoutes";
import { routeAlone } from "./helpers/money99aRoute";
import { stockRows } from "./helpers/money99bStock";
import { expectFailures } from "./helpers/money99dOutage";
import { cashierAt } from "./helpers/money99dPos";
import { expectReplies, MISSING_ID, ok } from "./helpers/routeReplies";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });
const DAY = "2026-05-04";

describe("a cashier", () => {
  it("sees the containers on the way to the shop, or an error", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const container = await s.container({ shop_name: "Yard", status: "OTW" });
      const { agent } = await cashierAt(w, w.locationId);
      const list = await ok({ agent }, "get", "/api/pos/containers-otw");
      expect(list.containers.map((row: { id: number }) => row.id)).toEqual([container]);
      await expectFailures(w, [
        { request: "get /api/pos/containers-otw", statement: /containers/, agent },
        { request: `get /api/pos/containers-otw/${container}`, statement: /containers/, agent },
        {
          request: `patch /api/pos/containers-otw/${container}/departure-date`,
          body: { portDepartureDate: DAY },
          statement: /update "containers"/,
          agent,
        },
      ]);
      expect(await w.q("SELECT port_departure_date FROM containers WHERE id = $1", [container])).toEqual([
        { port_departure_date: null },
      ]);
    }));

  it("sees an order leaving the shop, and none that only arrives or is between other shops", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Bale");
      const [store, shop] = [await s.place("Store"), await s.place("Shop")];
      const transfer = async (source_location_id: number, destination_location_id: number) => {
        const voucher_id = await s.voucher("StockTransfer");
        const transfer_id = await s.insert("stock_transfer_vouchers", {
          voucher_id,
          source_location_id,
          destination_location_id,
        });
        await s.insert("stock_transfer_items", {
          transfer_id,
          stock_item_id: item,
          source_location_id,
          quantity: 3,
          rate: 7,
          total_amount: 21,
        });
        return { voucher_id, transfer_id };
      };
      const mine = await transfer(w.locationId, shop);
      const arriving = await transfer(store, w.locationId);
      const other = await transfer(store, shop);
      const { agent } = await cashierAt(w, w.locationId);
      const read = await ok({ agent }, "get", `/api/stock-transfers?voucherId=${mine.voucher_id}`);
      expect(read).toMatchObject({ voucherId: mine.voucher_id, sourceLocationId: w.locationId });
      expect(read.items).toHaveLength(1);
      expect(read.items[0]).not.toHaveProperty("rate");
      expect(read.items[0]).not.toHaveProperty("totalAmount");
      await expectReplies({ agent }, [
        // The Daybook shows what arrives (tests/zambia-pos-daybook-transfers.test.ts); Orders does not.
        ["get", `/api/stock-transfers?voucherId=${arriving.voucher_id}`, null, 404],
        ["get", `/api/stock-transfers?voucherId=${other.voucher_id}`, null, 404],
        ["get", "/api/offloads/-5", null, 404, "Offload not found"],
      ]);
    }));

  it("without a shop sees no voucher and no complete revision history", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      await s.voucher("Sales", { location_id: w.locationId });
      const { agent } = await cashierAt(w, null);
      const page = await ok({ agent }, "get", "/api/vouchers?page=1&limit=10");
      expect(page).toMatchObject({ total: 0 });
      const session = { currentRole: "POS" };
      await w.setRole("POS");
      const history = await routeAlone(w, registerImmutableStockTransferRevisionRoutes, session).get(
        "/api/stock-transfers/1/revisions"
      );
      expect([history.status, history.body.message]).toEqual([
        403,
        "Complete revision history is outside your assigned location scope",
      ]);
    }));
});

describe("the monthly history of an item at a shop", () => {
  const history = (location: number, item: number) => `/api/locations/${location}/stock-items/${item}/monthly-summary`;

  it("is kept to the assigned shop and to real items", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Bale");
      const shop = await s.place("Shop");
      await w.q("UPDATE user_company_roles SET assigned_location_id = $1 WHERE user_id = $2", [w.locationId, w.userId]);
      await expectReplies(w, [
        ["get", history(shop, item), null, 403, "Location is outside your assigned scope"],
        ["get", history(w.locationId, MISSING_ID), null, 404, "Stock item or location not found"],
      ]);
      await expectFailures(w, [
        {
          request: `get ${history(w.locationId, item)}`,
          statement: /from "stock_items"/,
          reply: [503, "Inventory history authorization is unavailable"],
        },
      ]);
    }));
});

describe("a user whose role was taken away during the request", () => {
  it("reads no history, no revisions and no deductions", () =>
    erp(async (w) => {
      await w.q("DELETE FROM user_company_roles WHERE user_id = $1", [w.userId]);
      const gone = [403, "ACTIVE_COMPANY_ROLE_REQUIRED"];
      const read = async (register: Parameters<typeof routeAlone>[1], url: string) => {
        const res = await routeAlone(w, register).get(url);
        return [res.status, res.body.code];
      };
      expect(await read(registerImmutableStockTransferRevisionRoutes, "/api/stock-transfers/1/revisions")).toEqual(
        gone
      );
      expect(await read(registerWorkerDeductionsRoutes, "/api/factory/worker-deductions?history=complete")).toEqual(
        gone
      );
      expect(
        await read(
          registerLocationMonthlyVoucherRoutes,
          "/api/offline-reports/location-stock-movements/1/stock-items/1/vouchers/2026/5"
        )
      ).toEqual(gone);
      const [, , boundary] = posInventoryHistoryGuards;
      expect(
        await read(
          (app) => app.get("/api/locations/:locationId/stock-items/:stockItemId", boundary),
          "/api/locations/1/stock-items/1"
        )
      ).toEqual(gone);
    }));
});
