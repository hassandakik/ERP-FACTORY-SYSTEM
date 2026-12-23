/**
 * Sign-in hardening beyond the per-address limiter:
 *
 * - a per-username failure counter locks an account after ten failed
 *   sign-ins within fifteen minutes, whatever addresses they came from, and
 *   counts unknown usernames the same way so the lock reveals nothing;
 * - an unknown username is compared against a dummy bcrypt hash, so it costs
 *   the same as a wrong password (no username timing oracle).
 */
import { describe, expect, it, vi } from "vitest";
import request from "supertest";

import { LOGIN_LOCKOUT_MAX_FAILURES, createLoginFailureLockout } from "../server/security/loginFailureLockout";
import { verifyLoginPassword } from "../server/routes/helpers/passwordHelpers";
import { rolledBackApp, withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const PASSWORD = "rolledback-pass-123";
let ipSeq = 0;
const freshIp = () => `172.30.${(++ipSeq >> 8) & 255}.${ipSeq & 255}`;

describe("createLoginFailureLockout", () => {
  const options = { maxFailures: 3, windowMs: 60_000, lockMs: 120_000 };

  it("locks after the failure budget, case-insensitively, and unlocks when the lock lapses", () => {
    let now = 1_000_000;
    const lockout = createLoginFailureLockout({ ...options, now: () => now });
    lockout.recordFailure("Alice");
    lockout.recordFailure("alice ");
    expect(lockout.remainingLockMs("ALICE")).toBe(0);
    lockout.recordFailure("alice");
    expect(lockout.remainingLockMs("alice")).toBe(120_000);
    expect(lockout.remainingLockMs("bob")).toBe(0);
    now += 119_999;
    expect(lockout.remainingLockMs("alice")).toBe(1);
    now += 1;
    expect(lockout.remainingLockMs("alice")).toBe(0);
  });

  it("forgets failures older than the window and clears them on a successful sign-in", () => {
    let now = 0;
    const lockout = createLoginFailureLockout({ ...options, now: () => now });
    lockout.recordFailure("carol");
    lockout.recordFailure("carol");
    now += 60_000;
    lockout.recordFailure("carol");
    expect(lockout.remainingLockMs("carol")).toBe(0);
    lockout.recordFailure("carol");
    lockout.recordSuccess("carol");
    lockout.recordFailure("carol");
    lockout.recordFailure("carol");
    expect(lockout.remainingLockMs("carol")).toBe(0);
  });

  it("reports the failure that starts a lock, and only that one", () => {
    let now = 0;
    const lockout = createLoginFailureLockout({ ...options, now: () => now });
    expect([lockout.recordFailure("dave"), lockout.recordFailure("dave"), lockout.recordFailure("dave")]).toEqual([
      false,
      false,
      true,
    ]);
    // Failures while locked count towards the next lock, which takes the whole budget again.
    expect(lockout.recordFailure("dave")).toBe(false);
    now += 120_000;
    expect([lockout.recordFailure("dave"), lockout.recordFailure("dave"), lockout.recordFailure("dave")]).toEqual([
      false,
      false,
      true,
    ]);
  });

  it("stays bounded when many usernames are tried", () => {
    const lockout = createLoginFailureLockout({ ...options, maxTrackedUsernames: 5 });
    for (let index = 0; index < 50; index += 1) lockout.recordFailure(`user-${index}`);
    for (let index = 0; index < 3; index += 1) lockout.recordFailure("dave");
    expect(lockout.remainingLockMs("dave")).toBeGreaterThan(0);
  });
});

describe("verifyLoginPassword", () => {
  it("runs the same bcrypt comparison for an unknown user, against a dummy hash, and refuses", async () => {
    const compare = vi.fn(async (_password: string, _hash: string) => true);
    expect(await verifyLoginPassword("guess", undefined, compare)).toBe(false);
    expect(compare).toHaveBeenCalledTimes(1);
    const [password, hash] = compare.mock.calls[0];
    expect(password).toBe("guess");
    expect(hash).toMatch(/^\$2[aby]\$12\$/);
  });

  it("compares a known user's password against the stored hash", async () => {
    const compare = vi.fn(async (_password: string, hash: string) => hash === "stored");
    expect(await verifyLoginPassword("pw", "stored", compare)).toBe(true);
    expect(compare).toHaveBeenCalledWith("pw", "stored");
  });
});

describe("POST /api/auth/login account lockout", () => {
  const login = async (username: string, password: string) =>
    request(await rolledBackApp())
      .post("/api/auth/login")
      .set("X-Forwarded-For", freshIp())
      .send({ username, password });

  it("locks an account after ten failures from different addresses, even for the right password", async () => {
    await withFactoryWorld(async (w) => {
      for (let attempt = 0; attempt < LOGIN_LOCKOUT_MAX_FAILURES; attempt += 1) {
        expect((await login(w.username, `wrong-${attempt}`)).status).toBe(401);
      }
      const locked = await login(w.username, PASSWORD);
      expect(locked.status).toBe(429);
      expect(locked.body.code).toBe("LOGIN_ACCOUNT_LOCKED");
      expect(locked.headers["set-cookie"] ?? []).toEqual([]);
    });
  });

  it("locks an unknown username the same way, so the lock does not reveal which accounts exist", async () => {
    await withFactoryWorld(async (w) => {
      const ghost = `${w.username}_ghost`;
      for (let attempt = 0; attempt < LOGIN_LOCKOUT_MAX_FAILURES; attempt += 1) {
        const res = await login(ghost, "whatever");
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ message: "Invalid credentials" });
      }
      expect((await login(ghost, "whatever")).body.code).toBe("LOGIN_ACCOUNT_LOCKED");
      // Another account is untouched.
      expect((await login(w.username, PASSWORD)).status).toBe(200);
    });
  });

  it("clears the count on a successful sign-in", async () => {
    await withFactoryWorld(async (w) => {
      for (let attempt = 0; attempt < LOGIN_LOCKOUT_MAX_FAILURES - 1; attempt += 1) {
        expect((await login(w.username, "wrong")).status).toBe(401);
      }
      expect((await login(w.username, PASSWORD)).status).toBe(200);
      expect((await login(w.username, "wrong")).status).toBe(401);
      expect((await login(w.username, PASSWORD)).status).toBe(200);
    });
  });
});
