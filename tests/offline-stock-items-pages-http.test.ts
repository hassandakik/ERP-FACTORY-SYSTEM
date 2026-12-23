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

/** The decimal point keeps this from turning up by chance in the capture's hexadecimal revision or an id. */
const HIDDEN_PRICE = "73519.46";

describe("offline Stock Items all-page projection", () => {
  it("returns one minimized exact-filter capture with deterministic complete pages", () =>
    withFactoryWorld(async (w) => {
      const groupId = await w.one(
        `INSERT INTO stock_groups (company_id, code, name) VALUES ($1, $2, 'Prepared items') RETURNING id`,
        [w.companyId, `${w.tag}SI`]
      );
      const values: string[] = [];
      const params: unknown[] = [w.companyId, groupId];
      for (let index = 0; index < 101; index++) {
        const offset = params.length;
        params.push(`${w.tag}ITEM${String(index).padStart(3, "0")}`, `Prepared ${String(index).padStart(3, "0")}`);
        values.push(`($1, $${offset + 1}, $${offset + 2}, 'EA', $2, true, '${HIDDEN_PRICE}')`);
      }
      await w.q(
        `INSERT INTO stock_items (company_id, code, name, uom, stock_group_id, active, selling_price) VALUES ${values.join(",")}`,
        params
      );
      const capture = await w.agent
        .get("/api/stock-items")
        .query({ profile: "offline-pages", pageSize: 100, search: "Prepared", active: "true" });
      expect(capture.status).toBe(200);
      expect(capture.body).toMatchObject({
        basisVersion: "offline-stock-items-pages-v1",
        companyId: w.companyId,
        complete: true,
      });
      expect(capture.body.pages).toHaveLength(2);
      expect(capture.body.pages.map((page: { data: unknown[] }) => page.data.length)).toEqual([100, 1]);
      expect(capture.body.pages.every((page: { revision: string }) => page.revision === capture.body.revision)).toBe(
        true
      );
      expect(JSON.stringify(capture.body)).not.toMatch(/sellingPrice|companyId.*companyId/);
      expect(JSON.stringify(capture.body)).not.toContain(HIDDEN_PRICE);
      expect(Object.keys(capture.body.pages[0].data[0]).sort()).toEqual(["active", "code", "id", "name", "uom"]);

      await w.q(`UPDATE stock_items SET name = 'Changed later' WHERE company_id = $1 AND code = $2`, [
        w.companyId,
        `${w.tag}ITEM100`,
      ]);
      expect(capture.body.pages[1].data[0].name).toBe("Prepared 100");
      const fresh = await w.agent
        .get("/api/stock-items")
        .query({ profile: "offline-pages", pageSize: 100, search: "Prepared", active: "true" });
      expect(fresh.body.pages).toHaveLength(1);
      expect(fresh.body.revision).not.toBe(capture.body.revision);
    }));

  it("rejects unsupported scope and actors without Inventory access", () =>
    withFactoryWorld(async (w) => {
      expect((await w.agent.get("/api/stock-items").query({ profile: "offline-pages", pageSize: 99 })).status).toBe(
        400
      );
      expect(
        (await w.agent.get("/api/stock-items").query({ profile: "offline-pages", pageSize: 100, unknown: "x" })).status
      ).toBe(400);
      await denyInventory(w, "Normal User");
      expect(
        (
          await (
            await w.agentFor("Normal User")
          )
            .get("/api/stock-items")
            .query({ profile: "offline-pages", pageSize: 100 })
        ).status
      ).toBe(403);
      expect(
        (await (await w.agentFor("POS")).get("/api/stock-items").query({ profile: "offline-pages", pageSize: 100 }))
          .status
      ).toBe(403);
    }));
});
