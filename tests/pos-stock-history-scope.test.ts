/** A cashier assigned to more shops than the default one may open an item's stock history at each of them. */
import { describe, expect, it } from "vitest";

import { posInventoryHistoryGuards } from "../server/routes/stock-summary-location/posInventoryCostBoundary";
import { routeAlone } from "./helpers/money99aRoute";
import { stockRows } from "./helpers/money99bStock";
import { cashierAt } from "./helpers/money99dPos";
import { strangerCompany } from "./helpers/money99dAlone";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const history = (location: number, item: number) => `/api/locations/${location}/stock-items/${item}/monthly-summary`;

/** Three units worth 45 at a second shop, and a cashier whose default shop is the first. */
async function twoShops(w: FactoryWorld, seesCosts = false) {
  const s = await stockRows(w);
  const item = await s.item("Bale");
  const shop = await s.place("Shop");
  await s.hold(shop, item, "3", "15", "45");
  const cashier = await cashierAt(w, w.locationId);
  if (!seesCosts) {
    // The test world grants every named permission to every user.
    await w.q("DELETE FROM user_security_permissions WHERE user_id = $1", [cashier.userId]);
  }
  const assign = (location_id: number) =>
    s.insert("user_locations", { user_id: cashier.userId, company_id: w.companyId, location_id });
  await assign(w.locationId);
  return { s, item, shop, assign, agent: cashier.agent };
}

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });

describe("stock movement at an additional assigned POS location", () => {
  it("opens once the shop is assigned, without costs", () =>
    erp(async (w) => {
      const { item, shop, assign, agent } = await twoShops(w);
      expect((await agent.get(history(shop, item))).status).toBe(403);
      await assign(shop);
      const res = await agent.get(history(shop, item));
      expect(res.status, res.text).toBe(200);
      expect(res.body).toMatchObject({ costVisible: false, grandTotal: { closingQty: 3, closingValue: 0 } });
    }));

  it("shows costs only to a cashier who may see them", () =>
    erp(async (w) => {
      const { item, shop, assign, agent } = await twoShops(w, true);
      await assign(shop);
      const { body } = await agent.get(history(shop, item));
      expect(body).toMatchObject({ grandTotal: { closingQty: 3, closingValue: 45 } });
      expect(body).not.toHaveProperty("costVisible");
    }));

  it("keeps ERP location restrictions and rejects a stale session role", () =>
    erp(async (w) => {
      const { item, shop } = await twoShops(w);
      const [, , boundary] = posInventoryHistoryGuards;
      const read = (role: string) =>
        routeAlone(w, (app) => {
          app.use((req, _res, next) => {
            Object.assign(req, { user: { role } });
            next();
          });
          app.get("/api/locations/:locationId/stock-items/:stockItemId", boundary);
        }).get(`/api/locations/${shop}/stock-items/${item}`);
      await w.q("UPDATE user_company_roles SET assigned_location_id = $1 WHERE user_id = $2", [w.locationId, w.userId]);
      await w.setRole("Manager");
      expect((await read("Manager")).status).toBe(403);
      await w.setRole("POS");
      const stale = await read("Manager");
      expect((await read("POS")).status).toBe(599);
      expect([stale.status, stale.body.message]).toEqual([403, "Location is outside your assigned scope"]);
    }));

  it("rejects another company's item", () =>
    erp(async (w) => {
      const { s, shop, assign, agent } = await twoShops(w);
      await assign(shop);
      const foreign = await s.item("Foreign", { company_id: await strangerCompany(w) });
      expect((await agent.get(history(shop, foreign))).status).toBe(404);
    }));
});
