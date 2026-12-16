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

describe("exact offline stock projections", () => {
  it("returns only the selected Stock Query page and enforces the exact screen permission", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `INSERT INTO stock_items (company_id, code, name, uom, active)
         VALUES ($1, $2, 'Prepared fabric', 'EA', true), ($1, $3, 'Other item', 'EA', true)`,
        [w.companyId, `${w.tag}A`, `${w.tag}B`]
      );
      const path = "/api/offline-reports/stock-query-page";
      const response = await w.agent.get(path).query({ page: 1, pageSize: 25, search: "Prepared" });
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        basisVersion: "offline-stock-query-page-v1",
        companyId: w.companyId,
        completePage: true,
        scope: { page: 1, pageSize: 25, search: "Prepared" },
        page: 1,
        pageSize: 25,
        total: 1,
        totalPages: 1,
      });
      expect(response.body.data).toEqual([
        expect.objectContaining({ code: `${w.tag}A`, name: "Prepared fabric", active: true }),
      ]);
      expect(JSON.stringify(response.body)).not.toContain("opening");
      expect((await w.agent.get(path).query({ page: 1, pageSize: 250 })).status).toBe(400);
      expect((await w.agent.get(path).query({ page: 1, pageSize: 25, unknown: "x" })).status).toBe(400);
      await setRoleFeature(w, "Normal User", "mod_inventory", true);
      await setRoleFeature(w, "Normal User", "page_stock_query", false);
      expect((await (await w.agentFor("Normal User")).get(path).query({ page: 1, pageSize: 25 })).status).toBe(403);
    }));

  it("returns a complete minimized Offload search and rejects unsupported scope", () =>
    withFactoryWorld(async (w) => {
      const supplierId = await w.one(
        `INSERT INTO suppliers (company_id, code, legal_name, email, phone)
         VALUES ($1, $2, 'Private supplier', 'private@example.test', 'SECRET-PHONE') RETURNING id`,
        [w.companyId, `${w.tag}S`]
      );
      const itemId = await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Blue cloth', 'EA') RETURNING id`,
        [w.companyId, `${w.tag}I`]
      );
      const containerId = await w.one(
        `INSERT INTO containers (company_id, container_number, supplier_id, import_date, offload_date)
         VALUES ($1, $2, $3, '2026-12-01', '2026-12-05') RETURNING id`,
        [w.companyId, `${w.tag}C`, supplierId]
      );
      const poId = await w.one(
        `INSERT INTO purchase_orders (company_id, po_number, container_id, supplier_id)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [w.companyId, `${w.tag}PO`, containerId, supplierId]
      );
      await w.q(
        `INSERT INTO po_line_items (po_id, stock_item_id, item_name, quantity, rate, line_total)
         VALUES ($1, $2, 'Blue cloth', '2', '3', '6')`,
        [poId, itemId]
      );
      const path = "/api/offline-reports/offload-search";
      const response = await w.agent.get(path).query({ q: "Blue" });
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        basisVersion: "offline-offload-search-v1",
        companyId: w.companyId,
        complete: true,
        query: "Blue",
      });
      expect(response.body.rows).toEqual([
        {
          itemName: "Blue cloth",
          quantity: "2.000",
          rate: "3.00",
          lineTotal: "6.00",
          containerNumber: `${w.tag}C`,
          offloadDate: "2026-12-05",
        },
      ]);
      expect(JSON.stringify(response.body)).not.toMatch(/supplier|phone|email|poNumber|currency/i);
      expect((await w.agent.get(path).query({ q: "B" })).status).toBe(400);
      expect((await w.agent.get(path).query({ q: "Blue", supplierId })).status).toBe(400);
    }));

  it("binds Location Stock Movements to an explicitly permitted location and minimizes values", () =>
    withFactoryWorld(async (w) => {
      const itemId = await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Movement item', 'EA') RETURNING id`,
        [w.companyId, `${w.tag}M`]
      );
      await w.q(
        `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
         VALUES ($1, $2, $3, '4', '999', '3996')`,
        [w.companyId, w.locationId, itemId]
      );
      const path = `/api/offline-reports/location-stock-movements/${w.locationId}/stock-items/${itemId}/vouchers/2026/12`;
      const response = await w.agent.get(path);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        basisVersion: "offline-location-stock-movements-v1",
        companyId: w.companyId,
        complete: true,
        scope: { locationId: w.locationId, stockItemId: itemId, year: 2026, month: 12 },
      });
      expect(JSON.stringify(response.body.data)).not.toMatch(/rate|value|amount|voucherId|reference/i);
      expect((await w.agent.get(`${path}?startDate=2026-12-01`)).status).toBe(400);

      await setRoleFeature(w, "Normal User", "mod_inventory", true);
      await setRoleFeature(w, "Normal User", "page_location_inventory", true);
      const scoped = await w.agentFor("Normal User");
      await w.q(
        `UPDATE user_company_roles SET assigned_location_id = $1 WHERE company_id = $2 AND role = 'Normal User'`,
        [w.locationId, w.companyId]
      );
      const otherLocationId = await w.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Other yard') RETURNING id`,
        [w.companyId, `${w.tag}X`]
      );
      expect((await scoped.get(path)).status).toBe(200);
      expect(
        (
          await scoped.get(
            `/api/offline-reports/location-stock-movements/${otherLocationId}/stock-items/${itemId}/vouchers/2026/12`
          )
        ).status
      ).toBe(403);
    }));
});
