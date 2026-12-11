/**
 * ERP page grants and hidden-cost restrictions over HTTP in a rolled-back
 * world: an Admin reads and replaces them only for members of the selected
 * company, unknown or duplicate keys are refused, a replacement is complete
 * (no leftover grants), and a non-member is answered 404 with nothing written
 * or revealed.
 */
import { afterAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";
import { ERP_HIDDEN_COST_FIELD_KEYS } from "../shared/erpPageGrantInput";

afterAll(() => closeTestServer());

async function user(w: FactoryWorld, suffix: string, member: boolean) {
  const [row] = await w.q<{ id: string }>(`INSERT INTO users (username, password) VALUES ($1, 'x') RETURNING id`, [
    `${w.tag.toLowerCase()}_${suffix}`,
  ]);
  if (member) {
    await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Normal User')`, [
      row.id,
      w.companyId,
    ]);
  }
  return String(row.id);
}

const grants = async (w: FactoryWorld, userId: string) =>
  (
    await w.q<{ page_key: string }>(
      `SELECT page_key FROM erp_user_page_access WHERE user_id = $1 AND company_id = $2 ORDER BY page_key`,
      [userId, w.companyId]
    )
  ).map((row) => row.page_key);

describe("ERP page grants", () => {
  it("replaces a member's grants completely and refuses unknown or duplicate keys", () =>
    withFactoryWorld(async (w) => {
      const member = await user(w, "member", true);
      const path = `/api/erp-user-page-access/${member}`;
      expect((await w.agent.put(path).send({ pageKeys: ["accounts", "pos"] })).status).toBe(200);
      expect((await w.agent.get(path)).body.pageKeys.sort()).toEqual(["accounts", "pos"]);
      const replaced = await w.agent.put(path).send({ pageKeys: ["pos"] });
      expect(replaced.body.pageKeys).toEqual(["pos"]);
      expect(await grants(w, member)).toEqual(["pos"]);

      for (const pageKeys of [["pos", "pos"], ["not-a-page"], "pos"]) {
        const refused = await w.agent.put(path).send({ pageKeys });
        expect(refused.status, JSON.stringify(pageKeys)).toBe(400);
      }
      expect(await grants(w, member)).toEqual(["pos"]);
    }));

  it("answers 404 for a non-member and writes nothing", () =>
    withFactoryWorld(async (w) => {
      const outsider = await user(w, "outsider", false);
      const path = `/api/erp-user-page-access/${outsider}`;
      expect((await w.agent.get(path)).status).toBe(404);
      expect((await w.agent.put(path).send({ pageKeys: ["accounts"] })).status).toBe(404);
      expect(await grants(w, outsider)).toEqual([]);
    }));
});

describe("ERP hidden-cost restrictions", () => {
  const hidden = async (w: FactoryWorld, userId: string) =>
    (await w.q(`SELECT hidden_erp_cost_fields FROM users WHERE id = $1`, [userId]))[0].hidden_erp_cost_fields;

  it("updates a member's restrictions and refuses unknown or duplicate keys", () =>
    withFactoryWorld(async (w) => {
      const member = await user(w, "costs", true);
      const path = `/api/erp-user-hidden-costs/${member}`;
      const field = ERP_HIDDEN_COST_FIELD_KEYS[0];
      const saved = await w.agent.put(path).send({ hiddenCostFields: [field] });
      expect(saved.status, saved.text).toBe(200);
      expect((await w.agent.get(path)).body.hiddenCostFields).toEqual([field]);
      for (const hiddenCostFields of [[field, field], ["nope"]]) {
        expect((await w.agent.put(path).send({ hiddenCostFields })).status).toBe(400);
      }
      expect(await hidden(w, member)).toEqual([field]);
    }));

  it("neither reveals nor changes a non-member's global restrictions", () =>
    withFactoryWorld(async (w) => {
      const outsider = await user(w, "costout", false);
      const path = `/api/erp-user-hidden-costs/${outsider}`;
      const before = await hidden(w, outsider);
      expect((await w.agent.get(path)).status).toBe(404);
      expect((await w.agent.put(path).send({ hiddenCostFields: [ERP_HIDDEN_COST_FIELD_KEYS[0]] })).status).toBe(404);
      expect(await hidden(w, outsider)).toEqual(before);
    }));
});
