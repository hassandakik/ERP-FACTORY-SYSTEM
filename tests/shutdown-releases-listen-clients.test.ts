/**
 * Graceful shutdown must stop both LISTEN relays (the company FX rate cache
 * relay and the WebSocket realtime relay) before it closes the database pool.
 * Each relay holds a dedicated pool client, and pg's Pool.end() waits for
 * every checked-out client, so closing the pool first hung shutdown forever:
 * the CI boot step's `wait` on the app never returned and every backend shard
 * ran into its job timeout.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const order: string[] = [];
  return {
    order,
    end: vi.fn(async () => {
      order.push("pool.end");
    }),
    stopFxRelay: vi.fn(async () => {
      order.push("fx-relay.stop");
    }),
    closeWS: vi.fn(async () => {
      order.push("ws.close");
    }),
  };
});

vi.mock("../server/db", () => ({
  db: {},
  pool: { query: vi.fn(), connect: vi.fn(), end: h.end },
}));
vi.mock("../server/services/accounting/invalidateCompanyFxRateCaches", () => ({
  stopCompanyFxRateCacheRelay: h.stopFxRelay,
}));
vi.mock("../server/wsServer", () => ({ closeWS: h.closeWS }));

import { registerGracefulShutdown } from "../server/startup/listenWithRetry";

type Hook = () => Promise<void>;
const registry = globalThis as { __erpRegisterShutdownHook?: (name: string, hook: Hook) => void };

afterEach(() => {
  delete registry.__erpRegisterShutdownHook;
  h.order.length = 0;
});

describe("graceful shutdown releases LISTEN clients", () => {
  it("stops both relays before closing the pool", async () => {
    const hooks: Hook[] = [];
    registry.__erpRegisterShutdownHook = (_name, hook) => hooks.push(hook);
    registerGracefulShutdown();
    expect(hooks).toHaveLength(1);

    await hooks[0]();

    expect(h.order).toEqual(["fx-relay.stop", "ws.close", "pool.end"]);
  });

  it("still closes the pool when a relay fails to stop", async () => {
    const hooks: Hook[] = [];
    registry.__erpRegisterShutdownHook = (_name, hook) => hooks.push(hook);
    h.stopFxRelay.mockRejectedValueOnce(new Error("relay stop failed"));
    registerGracefulShutdown();

    await hooks[0]();

    expect(h.order).toEqual(["ws.close", "pool.end"]);
  });
});
