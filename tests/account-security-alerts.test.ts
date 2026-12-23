/**
 * Account-security alerts over HTTP, in one rolled-back company per test.
 *
 * Lockouts, recovery-code sign-ins, authenticator set-up and password changes
 * write a "SECURITY:" audit record for the account's company and notify the
 * account's own user, plus anyone chosen for "Account security alert" in
 * Notification Settings. Unknown usernames raise nothing.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";

import { LOGIN_LOCKOUT_MAX_FAILURES } from "../server/security/loginFailureLockout";
import { totpCodeForStep, totpStep } from "../server/security/totp";
import { settleAccountSecurityAlerts } from "../server/services/security/accountSecurityAlerts";
import { rolledBackApp, withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const PASSWORD = "rolledback-pass-123";
const savedRoles = process.env.TWO_FACTOR_REQUIRED_ROLES;
const savedEnabled = process.env.TWO_FACTOR_ENABLED;
let ipSeq = 0;
const freshIp = () => `172.31.${(++ipSeq >> 8) & 255}.${ipSeq & 255}`;

beforeEach(() => {
  delete process.env.TWO_FACTOR_ENABLED;
  delete process.env.TWO_FACTOR_REQUIRED_ROLES;
});
afterEach(() => {
  if (savedEnabled === undefined) delete process.env.TWO_FACTOR_ENABLED;
  else process.env.TWO_FACTOR_ENABLED = savedEnabled;
  if (savedRoles === undefined) delete process.env.TWO_FACTOR_REQUIRED_ROLES;
  else process.env.TWO_FACTOR_REQUIRED_ROLES = savedRoles;
});

async function login(username: string, password: string, address = freshIp()) {
  const agent = request.agent(await rolledBackApp());
  const post = (url: string, body: object = {}) => agent.post(url).set("X-Forwarded-For", address).send(body);
  return { agent, post, login: await post("/api/auth/login", { username, password }) };
}

/** The account-security alerts each user of the company received, oldest first. */
async function alertsFor(w: FactoryWorld) {
  await settleAccountSecurityAlerts();
  return w.q<{ recipient: string; title: string; triggered_by: string | null }>(
    `SELECT recipient_user_id AS recipient, title, triggered_by_user_id AS triggered_by
       FROM notifications WHERE company_id = $1 AND event_type = 'SECURITY_ACCOUNT_ALERT' ORDER BY id`,
    [w.companyId]
  );
}

async function securityAudit(w: FactoryWorld) {
  await settleAccountSecurityAlerts();
  const rows = await w.q<{ action: string; record_identifier: string }>(
    `SELECT action, record_identifier FROM audit_log
      WHERE company_id = $1 AND action LIKE 'SECURITY:%' ORDER BY id`,
    [w.companyId]
  );
  return rows.map((row) => row.action);
}

async function addUser(w: FactoryWorld, role: string) {
  const [user] = await w.q<{ id: string; username: string }>(
    `INSERT INTO users (username, password) SELECT $1, password FROM users WHERE id = $2 RETURNING id, username`,
    [`${w.tag.toLowerCase()}_${role.toLowerCase()}`, w.userId]
  );
  await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, $3)`, [
    user.id,
    w.companyId,
    role,
  ]);
  return { id: String(user.id), username: user.username };
}

describe("account security alerts", () => {
  it("tells the account and the chosen recipients when wrong passwords lock it", () =>
    withFactoryWorld(async (w) => {
      const watcher = await addUser(w, "Viewer");
      const rule = await w.agent
        .put("/api/notification-rules")
        .send({ eventType: "SECURITY_ACCOUNT_ALERT", recipientUserIds: [watcher.id] });
      expect(rule.status).toBe(200);

      for (let attempt = 0; attempt < LOGIN_LOCKOUT_MAX_FAILURES - 1; attempt += 1) {
        expect((await login(w.username, `wrong-${attempt}`)).login.status).toBe(401);
      }
      expect(await alertsFor(w)).toEqual([]);
      expect((await login(w.username, "wrong-last")).login.status).toBe(401);
      expect((await login(w.username, PASSWORD)).login.body.code).toBe("LOGIN_ACCOUNT_LOCKED");

      const alerts = await alertsFor(w);
      expect(alerts.map((a) => [a.recipient, a.title]).sort()).toEqual(
        [
          [w.userId, "Account locked"],
          [watcher.id, "Account locked"],
        ].sort()
      );
      expect(await securityAudit(w)).toEqual(["SECURITY:authentication:ACCOUNT_LOCKED:denied"]);
    }));

  it("raises nothing for an unknown username", () =>
    withFactoryWorld(async (w) => {
      for (let attempt = 0; attempt <= LOGIN_LOCKOUT_MAX_FAILURES; attempt += 1) {
        await login(`${w.username}_ghost`, "whatever");
      }
      expect(await alertsFor(w)).toEqual([]);
      const anywhere = await w.q(
        `SELECT 1 FROM audit_log WHERE action LIKE 'SECURITY:authentication:ACCOUNT_LOCKED:%' AND username = $1`,
        [`${w.username}_ghost`]
      );
      expect(anywhere).toEqual([]);
    }));

  it("reports authenticator set-up, a recovery-code sign-in and a lock after wrong codes", () =>
    withFactoryWorld(async (w) => {
      process.env.TWO_FACTOR_ENABLED = "1";
      process.env.TWO_FACTOR_REQUIRED_ROLES = "Admin";
      const enrol = await login(w.username, PASSWORD);
      const start = await enrol.post("/api/auth/2fa/enroll/start");
      const confirm = await enrol.post("/api/auth/2fa/enroll/confirm", {
        code: totpCodeForStep(start.body.secret, totpStep(Date.now()) - 1),
      });
      expect(confirm.status).toBe(200);

      const recovery = await login(w.username, PASSWORD);
      const signedIn = await recovery.post("/api/auth/2fa/verify", { recoveryCode: confirm.body.recoveryCodes[0] });
      expect(signedIn.status).toBe(200);

      // Ten wrong codes over two password steps (each ends after five) lock the account.
      for (let step = 0; step < 2; step += 1) {
        const guess = await login(w.username, PASSWORD);
        for (let attempt = 0; attempt < 5; attempt += 1) {
          expect((await guess.post("/api/auth/2fa/verify", { code: "000000" })).status).toBe(401);
        }
      }
      expect(
        (await (await login(w.username, PASSWORD)).post("/api/auth/2fa/verify", { code: "000000" })).body.code
      ).toBe("TWO_FACTOR_LOCKED");

      expect((await alertsFor(w)).map((a) => [a.recipient, a.title])).toEqual([
        [w.userId, "Authenticator app set up"],
        [w.userId, "Recovery code used"],
        [w.userId, "Wrong sign-in codes"],
      ]);
      expect(await securityAudit(w)).toEqual([
        "SECURITY:authentication:AUTHENTICATOR_ENROLLED:allowed",
        "SECURITY:authentication:RECOVERY_CODE_USED:allowed",
        "SECURITY:authentication:TWO_FACTOR_LOCKED:denied",
      ]);
    }));

  it("tells a user when they change their password and when an admin resets it", () =>
    withFactoryWorld(async (w) => {
      const staff = await addUser(w, "Viewer");
      const reset = await w.agent.post(`/api/admin/reset-password/${staff.id}`).send({ newPassword: "reset-pass-456" });
      expect(reset.status).toBe(200);

      const own = await w.agent
        .patch("/api/me/password")
        .send({ currentPassword: PASSWORD, newPassword: "changed-pass-789", confirmPassword: "changed-pass-789" });
      expect(own.status).toBe(200);

      expect(await alertsFor(w)).toEqual([
        { recipient: staff.id, title: "Password reset by an admin", triggered_by: w.userId },
        { recipient: w.userId, title: "Password changed", triggered_by: null },
      ]);
      expect(await securityAudit(w)).toEqual([
        "SECURITY:privileged-operation:PASSWORD_RESET_BY_ADMIN:allowed",
        "SECURITY:session:PASSWORD_CHANGED:allowed",
      ]);
    }));
});
