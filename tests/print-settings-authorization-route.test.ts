/**
 * The live Print Settings authorization, over HTTP in one rolled-back company per test.
 *
 * A privileged role opens Print Settings without a password. Anyone else needs an
 * active approver who holds Admin, Owner or Developer in this company; the
 * approval never changes the caller's own session or role.
 */
import request from "supertest";
import { describe, expect, it } from "vitest";
import { PRINT_SETTINGS_AUTHORIZATION_PATH } from "../shared/printSettingsAuthorization";
import { rolledBackApp, withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const PASSWORD = "rolledback-pass-123";
type Agent = ReturnType<typeof request.agent>;
const submit = (agent: Agent, body: Record<string, unknown>) =>
  agent.post(PRINT_SETTINGS_AUTHORIZATION_PATH).send(body);

/** A second user of this company with the given role, as an approver who never signs in. */
async function approver(w: FactoryWorld, role: string) {
  await w.agentFor(role);
  const [row] = await w.q<{ username: string; id: string }>(
    `SELECT u.username, u.id FROM users u JOIN user_company_roles r ON r.user_id = u.id
      WHERE r.company_id = $1 AND r.role = $2 AND u.id <> $3 ORDER BY u.id DESC LIMIT 1`,
    [w.companyId, role, w.userId]
  );
  return row;
}

/** A Normal User of this company who may use the Factory module, signed in. */
async function employeeOf(w: FactoryWorld) {
  await w.q(
    `INSERT INTO role_feature_permissions (company_id, role, feature_key, enabled) VALUES ($1, 'Normal User', 'mod_factory', true)`,
    [w.companyId]
  );
  return w.agentFor("Normal User");
}

async function roleOf(agent: Agent) {
  const me = await agent.get("/api/auth/me");
  expect(me.status).toBe(200);
  return me.body.currentRole ?? me.body.role;
}

describe("live print settings authorization route", () => {
  it("requires a signed-in user", async () => {
    const response = await submit(request.agent(await rolledBackApp()), {});
    expect(response.status).toBe(401);
  });

  it.each(["Admin", "Owner", "Developer"])("opens for %s without credentials", (role) =>
    withFactoryWorld(async (w) => {
      await w.setRole(role);
      const response = await submit(w.agent, {});
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ authorized: true });
      expect(response.headers["cache-control"]).toBe("no-store");
    })
  );

  it("does not trust a role sent by the caller", () =>
    withFactoryWorld(async (w) => {
      const employee = await employeeOf(w);
      expect((await submit(employee, {})).body).toEqual({ authorized: false });
      expect((await submit(employee, { role: "Admin" })).status).toBe(400);
    }));

  it.each(["Admin", "Owner", "Developer"])("accepts an active %s approver without changing the session", (role) =>
    withFactoryWorld(async (w) => {
      const employee = await employeeOf(w);
      const before = await roleOf(employee);
      const boss = await approver(w, role);

      const response = await submit(employee, { username: boss.username, password: PASSWORD });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ authorized: true });
      expect(await roleOf(employee)).toBe(before);
    })
  );

  it("refuses a wrong password, an unknown user, an inactive or unprivileged approver, and another company's admin", () =>
    withFactoryWorld(async (w) => {
      const employee = await employeeOf(w);
      const boss = await approver(w, "Admin");
      const refused = async (body: Record<string, unknown>) => {
        const response = await submit(employee, body);
        expect(response.status).toBe(403);
        expect(response.body).not.toHaveProperty("authorized");
      };

      await refused({ username: boss.username, password: "not-the-password" });
      await refused({ username: `${boss.username}_missing`, password: PASSWORD });

      const manager = await approver(w, "Manager");
      await refused({ username: manager.username, password: PASSWORD });

      await w.q(`UPDATE users SET active = false WHERE id = $1`, [boss.id]);
      await refused({ username: boss.username, password: PASSWORD });
      await w.q(`UPDATE users SET active = true WHERE id = $1`, [boss.id]);

      const other = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
        [`${w.tag}O`]
      );
      await w.q(`UPDATE user_company_roles SET company_id = $1 WHERE user_id = $2`, [other, boss.id]);
      await refused({ username: boss.username, password: PASSWORD });
    }));
});
