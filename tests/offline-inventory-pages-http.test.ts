import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function denyInventory(w: FactoryWorld, role: string) {
  await w.q(
    `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled)
     VALUES ($1, $2, 'mod_inventory', false)
     ON CONFLICT (company_id, role, feature_key) DO UPDATE SET enabled = false`,
    [w.companyId, role]
  );
}

describe("offline Inventory all-page projection", () => {
  it("returns one minimized active-company snapshot with deterministic tied-key pages", () =>
    withFactoryWorld(async (w) => {
      const tiedLocation = await w.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Yard') RETURNING id`,
        [w.companyId, `${w.tag}L2`]
      );
      const groupId = await w.one(
        `INSERT INTO stock_groups (company_id, code, name) VALUES ($1, $2, 'Prepared') RETURNING id`,
        [w.companyId, `${w.tag}G`]
      );
      const itemIds: number[] = [];
      for (const code of ["A", "C", "D"]) {
        itemIds.push(
          await w.one(
            `INSERT INTO stock_items (company_id, code, name, uom, stock_group_id)
             VALUES ($1, $2, $3, 'EA', $4) RETURNING id`,
            [w.companyId, `${w.tag}${code}`, code, groupId]
          )
        );
      }
      // Unlike "999", this can never be part of the capture time or an id in the reply.
      const hiddenValue = "98765.43";
      const inventoryIds: number[] = [];
      for (const [locationId, stockItemId, quantity] of [
        [w.locationId, itemIds[0], "1"],
        [tiedLocation, itemIds[0], "2"],
        [w.locationId, itemIds[1], "3"],
        [w.locationId, itemIds[2], "4"],
      ] as const) {
        inventoryIds.push(
          await w.one(
            `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, total_value)
             VALUES ($1, $2, $3, $4, $5) RETURNING id`,
            [w.companyId, locationId, stockItemId, quantity, hiddenValue]
          )
        );
      }

      const first = await w.agent.get("/api/offline-reports/inventory-pages").query({ pageSize: 2 });
      expect(first.status).toBe(200);
      expect(first.body).toMatchObject({
        basisVersion: "offline-inventory-pages-v1",
        companyId: w.companyId,
        complete: true,
        total: 4,
      });
      expect(first.body.pages.map((page: { revision: string }) => page.revision)).toEqual([
        first.body.revision,
        first.body.revision,
      ]);
      expect(
        first.body.pages.map((page: { data: Array<{ inventoryId: number }> }) => page.data.map((r) => r.inventoryId))
      ).toEqual([inventoryIds.slice(0, 2), inventoryIds.slice(2)]);
      expect(JSON.stringify(first.body)).not.toContain("totalValue");
      expect(JSON.stringify(first.body)).not.toContain(hiddenValue);

      const earlier = await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom, stock_group_id)
         VALUES ($1, $2, 'Earlier', 'EA', $3) RETURNING id`,
        [w.companyId, `${w.tag}0`, groupId]
      );
      await w.q(
        `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, total_value)
         VALUES ($1, $2, $3, '9', '999')`,
        [w.companyId, w.locationId, earlier]
      );
      await w.q(`UPDATE inventory SET quantity = '44' WHERE id = $1`, [inventoryIds[3]]);

      // The completed response is immutable. A fresh authoritative capture sees
      // both later changes and receives its own snapshot revision.
      expect(first.body.total).toBe(4);
      expect(first.body.pages[1].data[1].quantity).toBe("4.000");
      const fresh = await w.agent.get("/api/offline-reports/inventory-pages").query({ pageSize: 2 });
      expect(fresh.status).toBe(200);
      expect(fresh.body.total).toBe(5);
      expect(fresh.body.pages.flatMap((page: { data: unknown[] }) => page.data)).toEqual(
        expect.arrayContaining([expect.objectContaining({ inventoryId: inventoryIds[3], quantity: "44.000" })])
      );
    }));

  it("enforces Inventory permission, rejects POS, and binds location scope", () =>
    withFactoryWorld(async (w) => {
      const allowed = await w.agent.get("/api/offline-reports/inventory-pages").query({ locationId: w.locationId });
      expect(allowed.status).toBe(200);
      expect(allowed.body.filters.locationId).toBe(w.locationId);

      await denyInventory(w, "Normal User");
      expect((await (await w.agentFor("Normal User")).get("/api/offline-reports/inventory-pages")).status).toBe(403);
      expect((await (await w.agentFor("POS")).get("/api/offline-reports/inventory-pages")).status).toBe(403);
    }));
});
