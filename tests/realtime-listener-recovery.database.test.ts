/** The two database listeners (screen updates and cache clears) recover when their connection is cut. */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { startClusterCacheInvalidation } from "../server/lib/clusterCacheInvalidation";
import { startRealtimeBroadcastRelay } from "../server/lib/realtimeBroadcastRelay";

const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const cleanup: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  for (const step of cleanup.splice(0).reverse()) await step();
});
afterAll(() => admin.end());

function listenerPool() {
  const name = `listener-${randomUUID().slice(0, 8)}`;
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3, application_name: name });
  pool.on("error", () => undefined);
  cleanup.push(() => pool.end());
  const cut = () =>
    admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name=$1", [name]);
  return { pool, cut };
}

function closedPool() {
  return new pg.Pool({ connectionString: "postgresql://nobody@127.0.0.1:1/none", connectionTimeoutMillis: 200 });
}

describe("the screen update relay", () => {
  it("delivers again after its connection is cut and ignores what it cannot read", async () => {
    const { pool, cut } = listenerPool();
    const seen: Array<[string, unknown]> = [];
    const relay = startRealtimeBroadcastRelay({
      pool,
      instanceId: "listener",
      reconnectDelayMs: 400,
      onRemoteBroadcast: (data, options) => seen.push([data, options]),
    });
    cleanup.push(() => relay.stop());
    const sender = startRealtimeBroadcastRelay({
      pool: admin,
      instanceId: "sender",
      onRemoteBroadcast: () => undefined,
    });
    cleanup.push(() => sender.stop());
    await vi.waitFor(() => expect(relay.isReady() && sender.isReady()).toBe(true));
    await cut();
    await vi.waitFor(() => expect(relay.isReady()).toBe(false));
    await vi.waitFor(() => expect(relay.isReady()).toBe(true));

    await admin.query("SELECT pg_notify($1, 'not json')", ["erp_realtime_broadcast"]);
    await sender.publish("x".repeat(9000), {});
    await sender.publish("hello", { companyId: 7, userIds: ["u1", ""], excludeRealtimeClientId: "tab" });
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    expect(seen).toEqual([["hello", { companyId: 7, userIds: ["u1"], excludeRealtimeClientId: "tab" }]]);
  });

  it("keeps working on its own instance while the database is away, and stops cleanly", async () => {
    const pool = closedPool();
    const relay = startRealtimeBroadcastRelay({ pool, reconnectDelayMs: 10, onRemoteBroadcast: () => undefined });
    await expect(relay.publish("hello", {})).resolves.toBeUndefined();
    expect(relay.isReady()).toBe(false);
    await relay.stop();
    await pool.end();
  });
});

describe("the cache clear relay", () => {
  it("clears again after its connection is cut, and one failing handler does not stop the next message", async () => {
    const { pool, cut } = listenerPool();
    const cleared: number[] = [];
    const bus = startClusterCacheInvalidation({
      pool,
      instanceId: "listener",
      reconnectDelayMs: 400,
      handlers: {
        "company-settings": () => undefined,
        "company-rules": () => undefined,
        "company-fx-rate": (companyId) => {
          if (companyId === 1) throw new Error("cache unavailable");
          cleared.push(companyId);
        },
      },
    });
    cleanup.push(() => bus.stop());
    const sender = startClusterCacheInvalidation({
      pool: admin,
      instanceId: "sender",
      handlers: {
        "company-fx-rate": () => undefined,
        "company-settings": () => undefined,
        "company-rules": () => undefined,
      },
    });
    cleanup.push(() => sender.stop());
    await vi.waitFor(() => expect(bus.isReady() && sender.isReady()).toBe(true));
    await cut();
    await vi.waitFor(() => expect(bus.isReady()).toBe(false));
    await vi.waitFor(() => expect(bus.isReady()).toBe(true));
    await sender.publish({ kind: "company-fx-rate", companyId: 1 });
    await sender.publish({ kind: "company-fx-rate", companyId: 2 });
    await vi.waitFor(() => expect(cleared).toEqual([2]));
  });

  it("does not fail a save while the database is away", async () => {
    const pool = closedPool();
    const bus = startClusterCacheInvalidation({
      pool,
      reconnectDelayMs: 10,
      handlers: {
        "company-fx-rate": () => undefined,
        "company-settings": () => undefined,
        "company-rules": () => undefined,
      },
    });
    await expect(bus.publish({ kind: "company-fx-rate", companyId: 3 })).resolves.toBeUndefined();
    expect(bus.isReady()).toBe(false);
    await bus.stop();
    await pool.end();
  });
});
