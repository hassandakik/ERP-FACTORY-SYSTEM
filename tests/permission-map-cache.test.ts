/**
 * Role permissions and individual overrides are cached for a few seconds per
 * process, and every write path invalidates them: the first block checks the
 * cache itself, the second runs real admin writes over HTTP with the cache on
 * and checks that the next request sees the change.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createPermissionMapCache,
  invalidatePermissionCache,
  readPermissionCacheTtl,
} from "../server/services/security/permissionMapCache";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

const describeDatabase = process.env.DATABASE_URL ? describe : describe.skip;

function counter<T>(value: T) {
  const loader = async () => {
    loader.calls += 1;
    return value;
  };
  loader.calls = 0;
  return loader;
}

describe("permission map cache", () => {
  it("serves repeat reads within the TTL and reloads after it", async () => {
    let clock = 1_000;
    const cache = createPermissionMapCache({ ttlMs: 20_000, now: () => clock });
    const load = counter([]);
    await cache.roleFeaturePermissions(7, load);
    await cache.roleFeaturePermissions(7, load);
    expect(load.calls).toBe(1);
    clock += 20_001;
    await cache.roleFeaturePermissions(7, load);
    expect(load.calls).toBe(2);
  });

  it("invalidates one company, one person, or everything", async () => {
    const cache = createPermissionMapCache({ ttlMs: 20_000 });
    const roles7 = counter([]);
    const roles8 = counter([]);
    const alice = counter([]);
    const bob = counter([]);
    const readAll = async () => {
      await cache.roleFeaturePermissions(7, roles7);
      await cache.roleFeaturePermissions(8, roles8);
      await cache.userFeatureOverrides(7, "alice", alice);
      await cache.userFeatureOverrides(7, "bob", bob);
    };
    await readAll();
    cache.invalidate({ companyId: 7, userId: "alice" });
    await readAll();
    expect([roles7.calls, roles8.calls, alice.calls, bob.calls]).toEqual([2, 1, 2, 1]);
    cache.invalidate({ companyId: 7 });
    await readAll();
    expect([roles7.calls, roles8.calls, alice.calls, bob.calls]).toEqual([3, 1, 3, 2]);
    cache.invalidate();
    await readAll();
    expect([roles7.calls, roles8.calls, alice.calls, bob.calls]).toEqual([4, 2, 4, 3]);
  });

  it("does not keep a load that was in flight when the cache was invalidated", async () => {
    const cache = createPermissionMapCache({ ttlMs: 20_000 });
    let release: (rows: never[]) => void = () => undefined;
    let calls = 0;
    const slow = () => {
      calls += 1;
      return new Promise<never[]>((resolve) => (release = resolve));
    };
    const pending = cache.roleFeaturePermissions(7, slow);
    cache.invalidate({ companyId: 8 });
    release([]);
    await pending;
    await Promise.resolve();
    const again = cache.roleFeaturePermissions(7, slow);
    release([]);
    await again;
    expect(calls).toBe(2);
  });

  it("drops a failed load so the next read retries", async () => {
    const cache = createPermissionMapCache({ ttlMs: 20_000 });
    let calls = 0;
    const failing = async () => {
      calls += 1;
      throw new Error("boom");
    };
    await expect(cache.roleFeaturePermissions(7, failing)).rejects.toThrow("boom");
    await expect(cache.roleFeaturePermissions(7, failing)).rejects.toThrow("boom");
    expect(calls).toBe(2);
  });

  it("reads its TTL from PERMISSION_CACHE_TTL_MS: 20 s by default, off under tests, bounded", () => {
    expect(readPermissionCacheTtl({})).toBe(20_000);
    expect(readPermissionCacheTtl({ NODE_ENV: "test" })).toBe(0);
    expect(readPermissionCacheTtl({ NODE_ENV: "test", PERMISSION_CACHE_TTL_MS: "15000" })).toBe(15_000);
    expect(readPermissionCacheTtl({ PERMISSION_CACHE_TTL_MS: "0" })).toBe(0);
    expect(readPermissionCacheTtl({ PERMISSION_CACHE_TTL_MS: "600000" })).toBe(20_000);
  });
});

describeDatabase("permission cache invalidation on real writes (PostgreSQL)", () => {
  const GUARDED = "/api/stock-groups"; // permission: mod_inventory
  const previousTtl = process.env.PERMISSION_CACHE_TTL_MS;

  beforeAll(() => {
    process.env.PERMISSION_CACHE_TTL_MS = "30000";
    invalidatePermissionCache();
  });
  afterAll(async () => {
    if (previousTtl === undefined) delete process.env.PERMISSION_CACHE_TTL_MS;
    else process.env.PERMISSION_CACHE_TTL_MS = previousTtl;
    invalidatePermissionCache();
    await closeTestServer();
  });

  async function member(w: FactoryWorld, role: string) {
    const agent = await w.agentFor(role);
    const rows = await w.q<{ user_id: string }>(
      `SELECT user_id FROM user_company_roles WHERE company_id = $1 AND role = $2 ORDER BY id DESC LIMIT 1`,
      [w.companyId, role]
    );
    return { agent, id: String(rows[0].user_id) };
  }

  it("caches the rows: a change written straight to the table is not seen within the TTL", () =>
    withFactoryWorld(async (w) => {
      const person = await member(w, "Normal User");
      expect((await person.agent.get(GUARDED)).status).toBe(403);
      await w.q(
        `INSERT INTO user_feature_overrides (company_id, user_id, feature_key, enabled) VALUES ($1, $2, 'mod_inventory', true)`,
        [w.companyId, person.id]
      );
      expect((await person.agent.get(GUARDED)).status).toBe(403);
      invalidatePermissionCache({ companyId: w.companyId, userId: person.id });
      expect((await person.agent.get(GUARDED)).status).toBe(200);
    }));

  it("an individual override saved by an Admin applies on the next request", () =>
    withFactoryWorld(async (w) => {
      const person = await member(w, "Normal User");
      expect((await person.agent.get(GUARDED)).status).toBe(403);
      const saved = await w.agent
        .put(`/api/user-feature-overrides/${person.id}`)
        .send({ overrides: [{ featureKey: "mod_inventory", enabled: true }] });
      expect(saved.status, saved.text).toBe(200);
      expect((await person.agent.get(GUARDED)).status).toBe(200);
    }));

  it("a role permission saved by an Admin invalidates the company's cached rows", () =>
    withFactoryWorld(async (w) => {
      const manager = await member(w, "Manager");
      expect((await manager.agent.get(GUARDED)).status).toBe(200);
      // The storage upsert the admin role-permission route uses.
      const { storage } = await import("../server/storage");
      await storage.upsertRoleFeaturePermission({
        companyId: w.companyId,
        role: "Manager",
        featureKey: "mod_inventory",
        enabled: false,
      });
      expect((await manager.agent.get(GUARDED)).status).toBe(403);
    }));
});
