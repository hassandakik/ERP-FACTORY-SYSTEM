/** Supplier defaults for container shop, agent and duty: saving, clearing and filling blank containers. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { rowInserter } from "./helpers/insertRow";

const BASE = "/api/tracking-defaults";

describe("supplier tracking defaults", () => {
  it("saves a default, fills only the blanks of its containers and clears it again", async () => {
    await withFactoryWorld(async ({ agent, companyId, locationId, one, q, tag }) => {
      const insert = rowInserter(one);
      const supplier = (code: string) =>
        insert("suppliers", { company_id: companyId, code: `${tag}${code}`, legal_name: code, email: "s@x.test" });
      const [first, second] = [await supplier("Alpha"), await supplier("Beta")];
      const container = (supplierId: number, number: string, extra: Record<string, unknown> = {}) =>
        insert("containers", {
          company_id: companyId,
          container_number: number,
          supplier_id: supplierId,
          import_date: "2026-01-05",
          ...extra,
        });
      const blank = await container(first, "AAAA1111111", { agent: " " });
      const filled = await container(first, "AAAA2222222", { shop_name: "Kept", agent: "Own agent", duty_fee: "0" });
      const byLocation = await container(second, "BBBB1111111");
      const save = (id: number, body: Record<string, unknown>) => agent.put(`${BASE}/suppliers/${id}`).send(body);

      const saved = await save(first, { locationId, shopName: " North shop ", agentName: "Zed", dutyFee: "120.50" });
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body.default).toMatchObject({ shopName: "North shop", locationId: null, agentName: "Zed" });
      expect((await save(second, { locationId })).body.default).toMatchObject({ locationId, shopName: null });

      const listed = (await agent.get(`${BASE}/suppliers`)).body;
      expect(listed.suppliers).toMatchObject([
        { supplierId: first, shopName: "North shop", dutyFee: "120.50" },
        { supplierId: second, shopName: "Yard", locationId },
      ]);
      expect(listed.agentOptions).toEqual(["Own agent"]);

      const done = await agent.post(`${BASE}/backfill`).send({});
      expect(done.body).toEqual({
        success: true,
        containersUpdated: 2,
        shopsFilled: 2,
        agentsFilled: 1,
        dutiesFilled: 1,
      });
      const rows = await q(
        "SELECT id, shop_name, agent, duty_fee::float8 AS duty FROM containers WHERE company_id=$1 ORDER BY id",
        [companyId]
      );
      expect(rows).toEqual([
        { id: blank, shop_name: "North shop", agent: "Zed", duty: 120.5 },
        { id: filled, shop_name: "Kept", agent: "Own agent", duty: 0 },
        { id: byLocation, shop_name: "Yard", agent: null, duty: null },
      ]);
      expect((await agent.post(`${BASE}/backfill`).send({})).body.containersUpdated).toBe(0);

      expect((await save(first, { shopName: "", agentName: null })).body).toEqual({ success: true, default: null });
      expect(await q("SELECT supplier_id FROM supplier_tracking_defaults WHERE company_id=$1", [companyId])).toEqual([
        { supplier_id: second },
      ]);
    });
  });

  it("refuses suppliers and locations of other companies, and users who may not set defaults", async () => {
    await withFactoryWorld(async ({ agent, agentFor, companyId, one, tag }) => {
      const insert = rowInserter(one);
      const other = await insert("companies", { code: `${tag}X`, name: "Other" });
      const foreignLocation = await insert("locations", { company_id: other, code: `${tag}XL`, name: "Far" });
      const own = await insert("suppliers", {
        company_id: companyId,
        code: `${tag}S`,
        legal_name: "Own",
        email: "s@x.test",
      });
      const unknown = await agent.put(`${BASE}/suppliers/999999999`).send({ agentName: "Zed" });
      expect([unknown.status, unknown.body.message]).toEqual([400, "Supplier not found in the selected company"]);
      const far = await agent.put(`${BASE}/suppliers/${own}`).send({ locationId: foreignLocation });
      expect([far.status, far.body.message]).toEqual([400, "Location not found in the selected company"]);
      const viewer = await agentFor("View Only");
      expect((await viewer.put(`${BASE}/suppliers/${own}`).send({ agentName: "Zed" })).status).toBe(403);
    });
  });
});
