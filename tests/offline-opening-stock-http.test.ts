import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function setRoleFeature(w: FactoryWorld, role: string, featureKey: string, enabled: boolean) {
  await w.q(
    `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (company_id, role, feature_key) DO UPDATE SET enabled = EXCLUDED.enabled`,
    [w.companyId, role, featureKey, enabled]
  );
}

describe("offline Opening Stock atomic projection", () => {
  it("returns one complete minimized summary and grouped detail revision for the active company and locations", () =>
    withFactoryWorld(async (w) => {
      const secondLocationId = await w.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Second yard') RETURNING id`,
        [w.companyId, `${w.tag}L2`]
      );
      const groupId = await w.one(
        `INSERT INTO stock_groups (company_id, code, name) VALUES ($1, $2, 'Prepared group') RETURNING id`,
        [w.companyId, `${w.tag}G`]
      );
      const firstItemId = await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom, stock_group_id, opening_qty, opening_rate, opening_value)
         VALUES ($1, $2, 'Alpha item', 'EA', $3, '2', '999', '1998') RETURNING id`,
        [w.companyId, `${w.tag}A`, groupId]
      );
      const secondItemId = await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom, stock_group_id, opening_qty, opening_rate, opening_value)
         VALUES ($1, $2, 'Beta item', 'EA', $3, '3', '888', '2664') RETURNING id`,
        [w.companyId, `${w.tag}B`, groupId]
      );
      await w.q(
        `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
         VALUES ($1, $2, $3, '5', '777', '3885'), ($1, $4, $5, '7', '666', '4662')`,
        [w.companyId, w.locationId, firstItemId, secondLocationId, secondItemId]
      );

      const response = await w.agent
        .get("/api/offline-reports/opening-stock")
        .query({ locationIds: `${w.locationId},${secondLocationId}` });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        basisVersion: "opening-stock-atomic-v1",
        companyId: w.companyId,
        locationIds: [w.locationId, secondLocationId],
        complete: true,
        totalGroups: 1,
        totalItems: 2,
        grandTotal: { opening: { quantity: 5 }, closing: { quantity: 12 } },
      });
      expect(response.body.revision).toEqual(expect.any(String));
      expect(response.body.groups).toEqual([
        expect.objectContaining({
          id: groupId,
          code: `${w.tag}G`,
          name: "Prepared group",
          itemCount: 2,
          opening: { quantity: 5 },
          closing: { quantity: 12 },
          items: [
            { id: firstItemId, code: `${w.tag}A`, name: "Alpha item", uom: "EA", opening: { quantity: 2 }, closing: { quantity: 5 } },
            { id: secondItemId, code: `${w.tag}B`, name: "Beta item", uom: "EA", opening: { quantity: 3 }, closing: { quantity: 7 } },
          ],
        }),
      ]);
      const serialized = JSON.stringify(response.body);
      expect(serialized).not.toContain("openingRate");
      expect(serialized).not.toContain("openingValue");
      expect(serialized).not.toContain("averageRate");
      expect(serialized).not.toContain("totalValue");
      expect(serialized).not.toContain("999");
      expect(serialized).not.toContain("3885");
    }));

  it("requires exact Stock Items access and rejects invalid or out-of-scope locations", () =>
    withFactoryWorld(async (w) => {
      const path = "/api/offline-reports/opening-stock";
      expect((await w.agent.get(`${path}?unknown=1`)).status).toBe(400);
      expect((await w.agent.get(`${path}?locationIds=`)).status).toBe(400);
      expect((await w.agent.get(`${path}?locationIds=${w.locationId},${w.locationId}`)).status).toBe(400);
      expect((await w.agent.get(`${path}?locationIds=not-a-location`)).status).toBe(400);
      expect((await (await w.agentFor("POS")).get(path)).status).toBe(403);

      await setRoleFeature(w, "Normal User", "mod_inventory", true);
      await setRoleFeature(w, "Normal User", "page_stock_items", false);
      expect((await (await w.agentFor("Normal User")).get(path)).status).toBe(403);

      await setRoleFeature(w, "Normal User", "page_stock_items", true);
      await w.q(
        `UPDATE user_company_roles SET assigned_location_id = $1
         WHERE company_id = $2 AND role = 'Normal User'`,
        [w.locationId, w.companyId]
      );
      const otherLocationId = await w.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Other yard') RETURNING id`,
        [w.companyId, `${w.tag}LX`]
      );
      const deletedLocationId = await w.one(
        `INSERT INTO locations (company_id, code, name, deleted_at)
         VALUES ($1, $2, 'Deleted yard', NOW()) RETURNING id`,
        [w.companyId, `${w.tag}LD`]
      );
      const scopedAgent = await w.agentFor("Normal User");
      await w.q(
        `UPDATE user_company_roles SET assigned_location_id = $1
         WHERE company_id = $2 AND role = 'Normal User'`,
        [w.locationId, w.companyId]
      );
      expect((await scopedAgent.get(path).query({ locationIds: w.locationId })).status).toBe(200);
      expect((await scopedAgent.get(path).query({ locationIds: otherLocationId })).status).toBe(403);

      const allPermitted = await w.agent.get(path);
      expect(allPermitted.status).toBe(200);
      expect(allPermitted.body.locationIds).not.toContain(deletedLocationId);
    }));
});
