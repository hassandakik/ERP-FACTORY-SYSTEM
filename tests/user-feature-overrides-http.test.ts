/**
 * Individual access over HTTP in a rolled-back world against PostgreSQL.
 *
 * An Admin grants or denies one person a module, page or tab whatever their
 * role allows. The grant opens the real API for that person only, the browser
 * receives the merged rows, and the hard limits hold: POS, Admin and Developer
 * are refused, Settings and user management are never granted, nobody changes
 * their own access, non-members get 404 and every change is audited.
 */
import { afterAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

afterAll(() => closeTestServer());

const GUARDED = "/api/stock-groups"; // permission: mod_inventory

async function member(w: FactoryWorld, role: string) {
  const agent = await w.agentFor(role);
  const rows = await w.q<{ user_id: string }>(
    `SELECT user_id FROM user_company_roles WHERE company_id = $1 AND role = $2 ORDER BY id DESC LIMIT 1`,
    [w.companyId, role]
  );
  return { agent, id: String(rows[0].user_id) };
}

const save = (w: FactoryWorld, userId: string, overrides: unknown, reason?: string) =>
  w.agent.put(`/api/user-feature-overrides/${userId}`).send(reason ? { overrides, reason } : { overrides });

const stored = async (w: FactoryWorld, userId: string) =>
  w.q<{ feature_key: string; enabled: boolean }>(
    `SELECT feature_key, enabled FROM user_feature_overrides WHERE company_id = $1 AND user_id = $2 ORDER BY feature_key`,
    [w.companyId, userId]
  );

describe("individual access grants and denials", () => {
  it("grants a Normal User a module their role denies, for that person only", () =>
    withFactoryWorld(async (w) => {
      const person = await member(w, "Normal User");
      const colleague = await member(w, "Normal User");
      expect((await person.agent.get(GUARDED)).status).toBe(403);

      const saved = await save(w, person.id, [{ featureKey: "mod_inventory", enabled: true }], "Stock clerk");
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body.changes).toEqual([{ featureKey: "mod_inventory", old: null, new: true }]);
      expect(saved.body.roleAllowed.mod_inventory).toBe(false);
      expect(saved.body.effectiveAllowed.mod_inventory).toBe(true);

      expect((await person.agent.get(GUARDED)).status).toBe(200);
      expect((await colleague.agent.get(GUARDED)).status).toBe(403);

      const mine = await person.agent.get("/api/my-permissions");
      expect(mine.status).toBe(200);
      expect(mine.body).toContainEqual(
        expect.objectContaining({ featureKey: "mod_inventory", enabled: true, source: "user_override" })
      );

      const audit = await w.q<{ record_identifier: string; changes: Record<string, unknown> }>(
        `SELECT record_identifier, changes FROM audit_log WHERE company_id = $1 AND table_name = 'user_feature_overrides'`,
        [w.companyId]
      );
      expect(audit.map((row) => row.record_identifier)).toEqual([`user:${person.id} feature:mod_inventory`]);
      expect(audit[0].changes).toMatchObject({
        enabled: { old: null, new: true },
        reason: { old: null, new: "Stock clerk" },
      });
    }));

  it("denies a Manager a module the role allows and lifts it when the override is removed", () =>
    withFactoryWorld(async (w) => {
      const manager = await member(w, "Manager");
      expect((await manager.agent.get(GUARDED)).status).toBe(200);

      expect((await save(w, manager.id, [{ featureKey: "mod_inventory", enabled: false }])).status).toBe(200);
      expect((await manager.agent.get(GUARDED)).status).toBe(403);

      const cleared = await save(w, manager.id, []);
      expect(cleared.body.changes).toEqual([{ featureKey: "mod_inventory", old: false, new: null }]);
      expect(await stored(w, manager.id)).toEqual([]);
      expect((await manager.agent.get(GUARDED)).status).toBe(200);
    }));

  it("overrides a company-wide role restriction for one Manager", () =>
    withFactoryWorld(async (w) => {
      await w.q(
        `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled) VALUES ($1, 'Manager', 'mod_inventory', false)`,
        [w.companyId]
      );
      const manager = await member(w, "Manager");
      expect((await manager.agent.get(GUARDED)).status).toBe(403);
      expect((await save(w, manager.id, [{ featureKey: "mod_inventory", enabled: true }])).status).toBe(200);
      expect((await manager.agent.get(GUARDED)).status).toBe(200);
    }));

  it("adds a granted page to the person's ERP sidebar pages", () =>
    withFactoryWorld(async (w) => {
      const person = await member(w, "Normal User");
      expect((await person.agent.get("/api/my-erp-pages")).body.pageKeys).not.toContain("analytics");
      expect((await save(w, person.id, [{ featureKey: "page_analytics", enabled: true }])).status).toBe(200);
      expect((await person.agent.get("/api/my-erp-pages")).body.pageKeys).toContain("analytics");
    }));

  it("flips an existing override and reports the old and new value", () =>
    withFactoryWorld(async (w) => {
      const person = await member(w, "Owner");
      await save(w, person.id, [{ featureKey: "tab_workers_payroll", enabled: false }]);
      const flipped = await save(w, person.id, [{ featureKey: "tab_workers_payroll", enabled: true }]);
      expect(flipped.body.changes).toEqual([{ featureKey: "tab_workers_payroll", old: false, new: true }]);
      expect(await stored(w, person.id)).toEqual([{ feature_key: "tab_workers_payroll", enabled: true }]);
      const again = await save(w, person.id, [{ featureKey: "tab_workers_payroll", enabled: true }]);
      expect(again.body.message).toBe("No changes");
    }));
});

describe("hard limits", () => {
  it("keeps POS users exactly as they are, even with a stored override", () =>
    withFactoryWorld(async (w) => {
      const pos = await member(w, "POS");
      const before = (await pos.agent.get(GUARDED)).status;
      const refused = await save(w, pos.id, [{ featureKey: "mod_inventory", enabled: false }]);
      expect(refused.status).toBe(409);
      expect(refused.body.code).toBe("USER_OVERRIDE_POS_ROLE");
      expect(await stored(w, pos.id)).toEqual([]);

      // Even a row written outside the API changes nothing for POS.
      await w.q(
        `INSERT INTO user_feature_overrides (company_id, user_id, feature_key, enabled) VALUES ($1, $2, 'mod_inventory', false)`,
        [w.companyId, pos.id]
      );
      expect((await pos.agent.get(GUARDED)).status).toBe(before);
      const read = await w.agent.get(`/api/user-feature-overrides/${pos.id}`);
      expect(read.body).toMatchObject({ eligible: false, ineligibleReason: "pos_role" });
      expect(read.body.overrides[0].applied).toBe(false);
    }));

  it("refuses Admin and Developer members", () =>
    withFactoryWorld(async (w) => {
      for (const role of ["Admin", "Developer"]) {
        const person = await member(w, role);
        const refused = await save(w, person.id, [{ featureKey: "mod_inventory", enabled: false }]);
        expect(refused.status, role).toBe(409);
        expect(refused.body.code).toBe("USER_OVERRIDE_SYSTEM_ROLE");
      }
    }));

  it("never grants Settings or user management and never grants actions to View Only", () =>
    withFactoryWorld(async (w) => {
      const person = await member(w, "Manager");
      for (const featureKey of ["page_settings", "mod_settings", "act_manage_users", "act_manage_companies"]) {
        const refused = await save(w, person.id, [{ featureKey, enabled: true }]);
        expect(refused.status, featureKey).toBe(400);
        expect(refused.body.code).toBe("USER_OVERRIDE_NEVER_GRANTED");
      }
      // Denying them is allowed.
      expect((await save(w, person.id, [{ featureKey: "page_settings", enabled: false }])).status).toBe(200);

      const viewer = await member(w, "View Only");
      const action = await save(w, viewer.id, [{ featureKey: "act_create_voucher", enabled: true }]);
      expect(action.status).toBe(400);
      expect(action.body.code).toBe("USER_OVERRIDE_READ_ONLY_ROLE_ACTION");
    }));

  it("refuses changes to the administrator's own access", () =>
    withFactoryWorld(async (w) => {
      const refused = await save(w, w.userId, [{ featureKey: "mod_inventory", enabled: true }]);
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe("SELF_ACCESS_CHANGE_FORBIDDEN");
    }));

  it("refuses unknown, duplicate and POS capability keys without writing", () =>
    withFactoryWorld(async (w) => {
      const person = await member(w, "Manager");
      for (const overrides of [
        [{ featureKey: "not_a_key", enabled: true }],
        [{ featureKey: "pos_perm_refund", enabled: true }],
        [
          { featureKey: "page_analytics", enabled: true },
          { featureKey: "page_analytics", enabled: false },
        ],
      ]) {
        expect((await save(w, person.id, overrides)).status, JSON.stringify(overrides)).toBe(400);
      }
      expect(await stored(w, person.id)).toEqual([]);
    }));

  it("answers 404 for a person outside the company", () =>
    withFactoryWorld(async (w) => {
      const [outsider] = await w.q<{ id: string }>(
        `INSERT INTO users (username, password) VALUES ($1, 'x') RETURNING id`,
        [`${w.tag.toLowerCase()}_outsider`]
      );
      const path = `/api/user-feature-overrides/${outsider.id}`;
      expect((await w.agent.get(path)).status).toBe(404);
      expect((await save(w, String(outsider.id), [{ featureKey: "mod_inventory", enabled: true }])).status).toBe(404);
      expect(await stored(w, String(outsider.id))).toEqual([]);
    }));

  it("is closed to non-administrators", () =>
    withFactoryWorld(async (w) => {
      const manager = await member(w, "Manager");
      const target = await member(w, "Normal User");
      expect((await manager.agent.get(`/api/user-feature-overrides/${target.id}`)).status).toBe(403);
      expect(
        (
          await manager.agent
            .put(`/api/user-feature-overrides/${target.id}`)
            .send({ overrides: [{ featureKey: "mod_inventory", enabled: true }] })
        ).status
      ).toBe(403);
      expect(await stored(w, target.id)).toEqual([]);
    }));
});
