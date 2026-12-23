/**
 * Two-factor sign-in over HTTP, in one rolled-back company per test.
 *
 * With TWO_FACTOR_REQUIRED_ROLES naming the user's role, a correct password
 * no longer signs in: it starts a pending step that only an authenticator
 * code (or a single-use recovery code) completes. A user with no authenticator
 * enrols during that step. Codes cannot be replayed and wrong codes end the
 * step.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";

import { rolledBackApp, withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { totpCodeForStep, totpStep } from "../server/security/totp";

const PASSWORD = "rolledback-pass-123";
const savedRoles = process.env.TWO_FACTOR_REQUIRED_ROLES;
const savedEnabled = process.env.TWO_FACTOR_ENABLED;
let ip = 0;

// The world fixture signs its Admin in first; tests turn the requirement on afterwards.
const requireFor = (roles: string) => {
  process.env.TWO_FACTOR_ENABLED = "1";
  process.env.TWO_FACTOR_REQUIRED_ROLES = roles;
};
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

/** A fresh browser that has given the right password. */
async function passwordStep(username: string) {
  const agent = request.agent(await rolledBackApp());
  const address = `10.251.${(++ip >> 8) & 255}.${ip & 255}`;
  const post = (url: string, body: object = {}) => agent.post(url).set("X-Forwarded-For", address).send(body);
  const login = await post("/api/auth/login", { username, password: PASSWORD });
  return { agent, post, login, me: () => agent.get("/api/auth/me").set("X-Forwarded-For", address) };
}

const currentCode = (secret: string, offset = 0) => totpCodeForStep(secret, totpStep(Date.now()) + offset);

/** Enrols the world's Admin and returns the secret and recovery codes. */
async function enrol(w: FactoryWorld) {
  const browser = await passwordStep(w.username);
  const start = await browser.post("/api/auth/2fa/enroll/start");
  expect(start.status).toBe(200);
  const confirm = await browser.post("/api/auth/2fa/enroll/confirm", { code: currentCode(start.body.secret, -1) });
  expect(confirm.status).toBe(200);
  return { secret: start.body.secret as string, recoveryCodes: confirm.body.recoveryCodes as string[] };
}

describe("two-factor sign-in", () => {
  it("makes a required user enrol before the session is issued", () =>
    withFactoryWorld(async (w) => {
      requireFor("Admin");
      const browser = await passwordStep(w.username);
      expect(browser.login.status).toBe(200);
      expect(browser.login.body).toEqual({ twoFactorRequired: true, enrollmentRequired: true });
      expect((await browser.me()).status).toBe(401);

      // No code can be checked before enrolment starts.
      const early = await browser.post("/api/auth/2fa/enroll/confirm", { code: "123456" });
      expect(early.body.code).toBe("TWO_FACTOR_NOT_STARTED");
      const verifyFirst = await browser.post("/api/auth/2fa/verify", { code: "123456" });
      expect(verifyFirst.body.code).toBe("TWO_FACTOR_ENROLLMENT_REQUIRED");

      const start = await browser.post("/api/auth/2fa/enroll/start");
      expect(start.status).toBe(200);
      expect(start.body.secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(new URL(start.body.otpauthUri).searchParams.get("secret")).toBe(start.body.secret);
      expect(start.body.accountName).toBe(w.username);

      const wrong = await browser.post("/api/auth/2fa/enroll/confirm", { code: "000000" });
      expect(wrong.status).toBe(401);
      expect(wrong.body).toMatchObject({ code: "TWO_FACTOR_CODE_INVALID", attemptsRemaining: 4 });
      expect(await w.q(`SELECT 1 FROM user_two_factor WHERE user_id = $1`, [w.userId])).toEqual([]);

      const confirm = await browser.post("/api/auth/2fa/enroll/confirm", { code: currentCode(start.body.secret) });
      expect(confirm.status).toBe(200);
      expect(confirm.body).toMatchObject({ id: w.userId, username: w.username });
      expect(confirm.body).not.toHaveProperty("password");
      expect(confirm.body.recoveryCodes).toHaveLength(10);
      expect((await browser.me()).status).toBe(200);

      const [stored] = await w.q<{ secret_ciphertext: string }>(
        `SELECT secret_ciphertext FROM user_two_factor WHERE user_id = $1`,
        [w.userId]
      );
      expect(stored.secret_ciphertext).not.toContain(start.body.secret);
      const codes = await w.q<{ code_hash: string }>(
        `SELECT code_hash FROM user_two_factor_recovery_codes WHERE user_id = $1`,
        [w.userId]
      );
      expect(codes).toHaveLength(10);
      expect(codes.map((row) => row.code_hash)).not.toContain(confirm.body.recoveryCodes[0]);
    }));

  it("keeps the first authenticator when two browsers set one up at the same time", () =>
    withFactoryWorld(async (w) => {
      requireFor("Admin");
      const first = await passwordStep(w.username);
      const second = await passwordStep(w.username);
      const firstStart = await first.post("/api/auth/2fa/enroll/start");
      const secondStart = await second.post("/api/auth/2fa/enroll/start");
      expect([firstStart.status, secondStart.status]).toEqual([200, 200]);

      const firstConfirm = await first.post("/api/auth/2fa/enroll/confirm", {
        code: currentCode(firstStart.body.secret),
      });
      expect(firstConfirm.status).toBe(200);
      const [saved] = await w.q<{ secret_ciphertext: string }>(
        `SELECT secret_ciphertext FROM user_two_factor WHERE user_id = $1`,
        [w.userId]
      );

      const late = await second.post("/api/auth/2fa/enroll/confirm", { code: currentCode(secondStart.body.secret) });
      expect(late.status).toBe(409);
      expect(late.body.code).toBe("TWO_FACTOR_ENROLLED");
      expect((await second.me()).status).toBe(401);
      expect(await w.q(`SELECT secret_ciphertext FROM user_two_factor WHERE user_id = $1`, [w.userId])).toEqual([
        saved,
      ]);
      const codes = await w.q(`SELECT 1 FROM user_two_factor_recovery_codes WHERE user_id = $1`, [w.userId]);
      expect(codes).toHaveLength(10);
    }));

  it("signs an enrolled user in with a code once, and refuses the same code again", () =>
    withFactoryWorld(async (w) => {
      requireFor("Admin");
      const { secret } = await enrol(w);
      const browser = await passwordStep(w.username);
      expect(browser.login.body).toEqual({ twoFactorRequired: true, enrollmentRequired: false });
      const enrolAgain = await browser.post("/api/auth/2fa/enroll/start");
      expect(enrolAgain.status).toBe(409);

      const code = currentCode(secret);
      const ok = await browser.post("/api/auth/2fa/verify", { code });
      expect(ok.status).toBe(200);
      expect(ok.body.username).toBe(w.username);
      expect((await browser.me()).status).toBe(200);

      const replay = await passwordStep(w.username);
      const refused = await replay.post("/api/auth/2fa/verify", { code });
      expect(refused.status).toBe(401);
      expect(refused.body.code).toBe("TWO_FACTOR_CODE_INVALID");
      expect((await replay.me()).status).toBe(401);
    }));

  it("accepts each recovery code once", () =>
    withFactoryWorld(async (w) => {
      requireFor("Admin");
      const { recoveryCodes } = await enrol(w);
      const first = await passwordStep(w.username);
      const typed = recoveryCodes[0].toLowerCase().replace(/-/g, " ");
      const ok = await first.post("/api/auth/2fa/verify", { recoveryCode: typed });
      expect(ok.status).toBe(200);
      expect(ok.body.recoveryCodesRemaining).toBe(9);

      const second = await passwordStep(w.username);
      const reused = await second.post("/api/auth/2fa/verify", { recoveryCode: recoveryCodes[0] });
      expect(reused.status).toBe(401);
      expect((await second.me()).status).toBe(401);
    }));

  it("ends the pending step after five wrong codes", () =>
    withFactoryWorld(async (w) => {
      requireFor("Admin");
      const { secret } = await enrol(w);
      const browser = await passwordStep(w.username);
      for (let attempt = 4; attempt >= 0; attempt -= 1) {
        const res = await browser.post("/api/auth/2fa/verify", { code: "000000" });
        expect(res.body.attemptsRemaining).toBe(attempt);
      }
      const after = await browser.post("/api/auth/2fa/verify", { code: currentCode(secret, 1) });
      expect(after.status).toBe(401);
      expect(after.body.code).toBe("TWO_FACTOR_SIGN_IN_EXPIRED");
      expect((await browser.me()).status).toBe(401);
    }));

  it("refuses every step without a correct password first", async () => {
    requireFor("Admin");
    const agent = request.agent(await rolledBackApp());
    const steps: [string, object][] = [
      ["/api/auth/2fa/enroll/start", {}],
      ["/api/auth/2fa/enroll/confirm", { code: "123456" }],
      ["/api/auth/2fa/verify", { code: "123456" }],
    ];
    for (const [url, body] of steps) {
      const res = await agent.post(url).set("X-Forwarded-For", "10.251.255.1").send(body);
      expect(res.status, url).toBe(401);
      expect(res.body.code, url).toBe("TWO_FACTOR_SIGN_IN_EXPIRED");
    }
  });

  it("leaves roles that are not required alone, but still asks anyone enrolled", () =>
    withFactoryWorld(async (w) => {
      requireFor("Admin");
      requireFor("Owner");
      const plain = await passwordStep(w.username);
      expect(plain.login.body).toMatchObject({ id: w.userId, username: w.username });
      expect((await plain.me()).status).toBe(200);

      requireFor("Admin");
      await enrol(w);
      requireFor("none");
      const enrolled = await passwordStep(w.username);
      expect(enrolled.login.body).toEqual({ twoFactorRequired: true, enrollmentRequired: false });
    }));

  it("lets enrolled users sign in with a correct password when disabled, without deleting enrollment", () =>
    withFactoryWorld(async (w) => {
      requireFor("Admin");
      await enrol(w);
      const pending = await passwordStep(w.username);
      delete process.env.TWO_FACTOR_ENABLED;
      const expired = await pending.post("/api/auth/2fa/verify", { code: "123456" });
      expect(expired.body.code).toBe("TWO_FACTOR_SIGN_IN_EXPIRED");
      expect((await pending.me()).status).toBe(401);
      const plain = await passwordStep(w.username);
      expect(plain.login.body).toMatchObject({ id: w.userId, username: w.username });
      expect((await plain.me()).status).toBe(200);
      expect(await w.q(`SELECT 1 FROM user_two_factor WHERE user_id = $1`, [w.userId])).toHaveLength(1);
      requireFor("Admin");
      const restored = await passwordStep(w.username);
      expect(restored.login.body).toEqual({ twoFactorRequired: true, enrollmentRequired: false });
    }));

  it("still refuses a wrong password before any second factor", () =>
    withFactoryWorld(async (w) => {
      requireFor("Admin");
      const agent = request.agent(await rolledBackApp());
      const res = await agent
        .post("/api/auth/login")
        .set("X-Forwarded-For", "10.251.254.1")
        .send({ username: w.username, password: "wrong-password-1" });
      expect(res.status).toBe(401);
      expect(res.body).not.toHaveProperty("twoFactorRequired");
    }));
});
