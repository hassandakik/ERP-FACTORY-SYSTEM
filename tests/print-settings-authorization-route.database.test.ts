/** Opening the printer settings, through the real login, roles and password check. */
import { describe, expect, it } from "vitest";
import { PRINT_SETTINGS_AUTHORIZATION_PATH } from "../shared/printSettingsAuthorization";
import { rolledBackApp, withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import request from "supertest";

const PASSWORD = "rolledback-pass-123";
type Agent = FactoryWorld["agent"];
const submit = (agent: Agent, body: object) => agent.post(PRINT_SETTINGS_AUTHORIZATION_PATH).send(body);

/** An employee of this company who may open the given factory pages. */
async function employeeWith(w: FactoryWorld, role: string, pages: string[]) {
  const agent = await w.agentFor(role);
  const { rows } = await w.client.query<{ id: string }>(
    `SELECT user_id AS id FROM user_company_roles WHERE company_id = $1 AND role = $2 ORDER BY id DESC LIMIT 1`,
    [w.companyId, role]
  );
  await w.q(
    `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled) VALUES ($1, $2, 'mod_factory', true)`,
    [w.companyId, role]
  );
  await w.q(
    `INSERT INTO factory_user_profiles (company_id, user_id, display_name, has_factory_access) VALUES ($1, $2, 'Clerk', true)`,
    [w.companyId, rows[0].id]
  );
  for (const page of pages)
    await w.q(`INSERT INTO factory_user_page_access (user_id, company_id, page_key) VALUES ($1, $2, $3)`, [
      rows[0].id,
      w.companyId,
      page,
    ]);
  return agent;
}

/** Another login with the fixture password; `role` is held in `companyId`. */
async function approver(w: FactoryWorld, role: string | null, companyId = w.companyId, active = true) {
  const username = `${w.tag.toLowerCase()}_${role ?? "none"}_${companyId}_${active}`;
  const [user] = await w.q<{ id: string }>(
    `INSERT INTO users (username, password, active) SELECT $1, password, $2 FROM users WHERE id = $3 RETURNING id`,
    [username, active, w.userId]
  );
  if (role)
    await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, $3)`, [
      user.id,
      companyId,
      role,
    ]);
  return { username, password: PASSWORD };
}

describe("live print settings authorization route", () => {
  it("requires authentication", async () => {
    const res = await request(await rolledBackApp())
      .post(PRINT_SETTINGS_AUTHORIZATION_PATH)
      .send({});
    expect(res.status).toBe(401);
  });

  it.each(["Admin", "Owner", "Developer"])("recognizes canonical %s without credentials", (role) =>
    withFactoryWorld(async (w) => {
      await w.setRole(role);
      const res = await submit(w.agent, {});
      expect(res.body).toEqual({ authorized: true });
      expect(res.headers["cache-control"]).toBe("no-store");
    })
  );

  it("does not trust a session override or caller-supplied role", () =>
    withFactoryWorld(async (w) => {
      const employee = await employeeWith(w, "Normal User", ["factory/stock-entry"]);
      const override = await w.agent.post("/api/factory/admin-verify").send(await approver(w, "Admin"));
      expect(override.status).toBe(200);
      await w.setRole("Normal User");
      expect((await submit(w.agent, {})).body).toEqual({ authorized: false });
      expect((await submit(employee, { role: "Admin" })).status).toBe(400);
    }));

  it.each(["Admin", "Owner", "Developer"])("accepts active %s and does not elevate the employee session", (role) =>
    withFactoryWorld(async (w) => {
      const employee = await employeeWith(w, "Normal User", ["factory/stock-entry"]);
      const before = (await employee.get("/api/auth/me")).body;
      expect((await submit(employee, await approver(w, role))).body).toEqual({ authorized: true });
      expect((await employee.get("/api/auth/me")).body).toEqual(before);
      expect((await submit(employee, {})).body).toEqual({ authorized: false });
    })
  );

  it("refuses an employee who may not open any label page", () =>
    withFactoryWorld(async (w) => {
      const employee = await employeeWith(w, "Normal User", ["factory/accounts"]);
      expect((await submit(employee, await approver(w, "Admin"))).status).toBe(403);
    }));

  it("rejects a bad password, an unknown, inactive or unprivileged approver and another company's admin", () =>
    withFactoryWorld(async (w) => {
      const employee = await employeeWith(w, "Normal User", ["factory/stock-entry"]);
      const boss = await approver(w, "Admin");
      const otherCompany = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
        [`${w.tag}X`]
      );
      const refused = [
        { ...boss, password: "wrong" },
        { username: `${w.tag}-nobody`, password: PASSWORD },
        await approver(w, "Admin", w.companyId, false),
        await approver(w, "Manager"),
        await approver(w, "Admin", otherCompany),
      ];
      for (const credentials of refused) {
        const res = await submit(employee, credentials);
        expect(res.status).toBe(403);
        expect(res.body.message).toContain("Invalid credentials or approver lacks privileged access");
      }
    }));
});
