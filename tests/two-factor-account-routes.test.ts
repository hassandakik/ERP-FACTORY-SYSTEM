/**
 * Managing two-step sign-in from a signed-in session (My Settings) and the
 * admin reset, over HTTP in one rolled-back company per test.
 *
 * A signed-in user sets up an authenticator with a code from it, replaces the
 * recovery codes with a current code, and turns it off with a code or a
 * recovery code. Codes cannot be replayed, and every change raises an account
 * alert. An admin can remove another user's authenticator only for a user they
 * may manage, never their own through that route.
 */
import { describe, expect, it } from "vitest";
import type request from "supertest";

import { totpCodeForStep, totpStep } from "../server/security/totp";
import { settleAccountSecurityAlerts } from "../server/services/security/accountSecurityAlerts";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

type Agent = ReturnType<typeof request.agent>;
const currentCode = (secret: string, offset = 0) => totpCodeForStep(secret, totpStep(Date.now()) + offset);

/** Sets up an authenticator from the signed-in session, confirmed with the previous time step's code. */
async function setUp(agent: Agent) {
  const start = await agent.post("/api/auth/2fa/setup/start").send({});
  expect(start.status).toBe(200);
  const confirm = await agent.post("/api/auth/2fa/setup/confirm").send({ code: currentCode(start.body.secret, -1) });
  expect(confirm.status).toBe(200);
  return { secret: start.body.secret as string, recoveryCodes: confirm.body.recoveryCodes as string[] };
}

/** The company's account-security audit actions, oldest first. */
async function securityAudit(w: FactoryWorld) {
  await settleAccountSecurityAlerts();
  const rows = await w.q<{ action: string }>(
    `SELECT action FROM audit_log WHERE company_id = $1 AND action LIKE 'SECURITY:%' ORDER BY id`,
    [w.companyId]
  );
  return rows.map((row) => row.action);
}

const enrolmentRows = (w: FactoryWorld, userId: string) =>
  w.q(
    `SELECT 'factor' AS kind FROM user_two_factor WHERE user_id = $1
     UNION ALL SELECT 'code' FROM user_two_factor_recovery_codes WHERE user_id = $1`,
    [userId]
  );

async function userIdOf(agent: Agent): Promise<string> {
  const me = await agent.get("/api/auth/me");
  expect(me.status).toBe(200);
  return String(me.body.id);
}

describe("two-step sign-in from My Settings", () => {
  it("sets up, replaces recovery codes and turns off with alerts at each step", () =>
    withFactoryWorld(async (w) => {
      const before = await w.agent.get("/api/auth/2fa/status");
      expect(before.status).toBe(200);
      expect(before.body).toMatchObject({ enrolled: false, recoveryCodesRemaining: 0, enabledAt: null });

      const start = await w.agent.post("/api/auth/2fa/setup/start").send({});
      expect(start.status).toBe(200);
      expect(start.body.secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(new URL(start.body.otpauthUri).searchParams.get("secret")).toBe(start.body.secret);

      // A wrong code is a 400 (never 401, which would sign the page out) and saves nothing.
      const wrong = await w.agent.post("/api/auth/2fa/setup/confirm").send({ code: "000000" });
      expect(wrong.status).toBe(400);
      expect(wrong.body.code).toBe("TWO_FACTOR_CODE_INVALID");
      expect(await enrolmentRows(w, w.userId)).toEqual([]);

      const setupCode = currentCode(start.body.secret);
      const confirm = await w.agent.post("/api/auth/2fa/setup/confirm").send({ code: setupCode });
      expect(confirm.status).toBe(200);
      expect(confirm.body.recoveryCodes).toHaveLength(10);
      const status = await w.agent.get("/api/auth/2fa/status");
      expect(status.body).toMatchObject({ enrolled: true, recoveryCodesRemaining: 10 });
      expect(status.body.enabledAt).toEqual(expect.any(String));

      // The code that confirmed the setup cannot be replayed to make new recovery codes.
      const replay = await w.agent.post("/api/auth/2fa/recovery-codes").send({ code: setupCode });
      expect(replay.body.code).toBe("TWO_FACTOR_CODE_INVALID");

      const fresh = await w.agent
        .post("/api/auth/2fa/recovery-codes")
        .send({ code: currentCode(start.body.secret, 1) });
      expect(fresh.status).toBe(200);
      expect(fresh.body.recoveryCodes).toHaveLength(10);
      expect(fresh.body.recoveryCodes).not.toContain(confirm.body.recoveryCodes[0]);

      // The replaced codes no longer work; a new one turns two-step sign-in off.
      const stale = await w.agent.delete("/api/auth/2fa").send({ recoveryCode: confirm.body.recoveryCodes[0] });
      expect(stale.body.code).toBe("TWO_FACTOR_CODE_INVALID");
      const removed = await w.agent.delete("/api/auth/2fa").send({ recoveryCode: fresh.body.recoveryCodes[0] });
      expect(removed.status).toBe(200);
      expect(await enrolmentRows(w, w.userId)).toEqual([]);
      expect((await w.agent.get("/api/auth/2fa/status")).body.enrolled).toBe(false);

      expect(await securityAudit(w)).toEqual([
        "SECURITY:authentication:AUTHENTICATOR_ENROLLED:allowed",
        "SECURITY:authentication:RECOVERY_CODES_REPLACED:allowed",
        "SECURITY:authentication:AUTHENTICATOR_REMOVED:allowed",
      ]);
    }));

  it("refuses a second setup, a confirm without a start and changes to a missing authenticator", () =>
    withFactoryWorld(async (w) => {
      const early = await w.agent.post("/api/auth/2fa/setup/confirm").send({ code: "123456" });
      expect(early.body.code).toBe("TWO_FACTOR_NOT_STARTED");
      expect((await w.agent.post("/api/auth/2fa/recovery-codes").send({ code: "123456" })).status).toBe(409);
      expect((await w.agent.delete("/api/auth/2fa").send({ code: "123456" })).body.code).toBe(
        "TWO_FACTOR_NOT_ENROLLED"
      );

      const { secret } = await setUp(w.agent);
      const again = await w.agent.post("/api/auth/2fa/setup/start").send({});
      expect(again.status).toBe(409);
      expect(again.body.code).toBe("TWO_FACTOR_ENROLLED");

      // Removal with a current code from the app works as well as a recovery code.
      expect((await w.agent.delete("/api/auth/2fa").send({ code: currentCode(secret) })).status).toBe(200);
    }));

  it("validates bodies and reports whether the account's role must use it", () =>
    withFactoryWorld(async (w) => {
      expect((await w.agent.post("/api/auth/2fa/setup/start").send({ extra: 1 })).status).toBe(400);
      expect((await w.agent.delete("/api/auth/2fa").send({ code: "1", recoveryCode: "x" })).status).toBe(400);

      const saved = { enabled: process.env.TWO_FACTOR_ENABLED, roles: process.env.TWO_FACTOR_REQUIRED_ROLES };
      try {
        process.env.TWO_FACTOR_ENABLED = "1";
        process.env.TWO_FACTOR_REQUIRED_ROLES = "Owner,Admin";
        expect((await w.agent.get("/api/auth/2fa/status")).body).toMatchObject({
          signInEnforced: true,
          requiredForAccount: true,
        });
        process.env.TWO_FACTOR_REQUIRED_ROLES = "Owner";
        expect((await w.agent.get("/api/auth/2fa/status")).body.requiredForAccount).toBe(false);
      } finally {
        for (const [name, value] of [
          ["TWO_FACTOR_ENABLED", saved.enabled],
          ["TWO_FACTOR_REQUIRED_ROLES", saved.roles],
        ] as const) {
          if (value === undefined) delete process.env[name];
          else process.env[name] = value;
        }
      }
      expect((await w.agent.get("/api/auth/2fa/status")).body.signInEnforced).toBe(false);
    }));
});

describe("admin reset of another user's two-step sign-in", () => {
  it("removes a managed user's authenticator and tells them", () =>
    withFactoryWorld(async (w) => {
      const manager = await w.agentFor("Manager");
      const managerId = await userIdOf(manager);
      await setUp(manager);

      const reset = await w.agent.delete(`/api/admin/users/${managerId}/two-factor`).send({});
      expect(reset.status).toBe(200);
      expect(await enrolmentRows(w, managerId)).toEqual([]);
      expect(await securityAudit(w)).toEqual([
        "SECURITY:authentication:AUTHENTICATOR_ENROLLED:allowed",
        "SECURITY:privileged-operation:AUTHENTICATOR_RESET_BY_ADMIN:allowed",
      ]);

      const twice = await w.agent.delete(`/api/admin/users/${managerId}/two-factor`).send({});
      expect(twice.status).toBe(409);
      expect(twice.body.code).toBe("TWO_FACTOR_NOT_ENROLLED");
    }));

  it("refuses non-admins, the admin's own account and users outside the admin's company", () =>
    withFactoryWorld(async (w) => {
      await setUp(w.agent);
      const self = await w.agent.delete(`/api/admin/users/${w.userId}/two-factor`).send({});
      expect(self.status).toBe(400);
      expect(self.body.code).toBe("TWO_FACTOR_RESET_SELF");

      const manager = await w.agentFor("Manager");
      expect((await manager.delete(`/api/admin/users/${w.userId}/two-factor`).send({})).status).toBe(403);

      const otherCompany = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
        [`${w.tag}X`]
      );
      const [outsider] = await w.q<{ id: string }>(
        `INSERT INTO users (username, password) SELECT $1, password FROM users WHERE id = $2 RETURNING id`,
        [`${w.tag.toLowerCase()}_outsider`, w.userId]
      );
      await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Manager')`, [
        outsider.id,
        otherCompany,
      ]);
      const outside = await w.agent.delete(`/api/admin/users/${outsider.id}/two-factor`).send({});
      expect(outside.status).toBe(404);

      // The admin's own authenticator is untouched by every refused call.
      expect((await w.agent.get("/api/auth/2fa/status")).body.enrolled).toBe(true);
    }));
});
