/**
 * Graceful shutdown must stop the LISTEN relays (the company FX rate cache
 * relay and the WebSocket realtime relay) before it ends the database pool.
 * Each relay holds a dedicated pool client, and pg's Pool.end() waits for
 * every checked-out client, so ending the pool first hung shutdown forever:
 * the CI boot step's `wait` on the app never returned and every backend shard
 * ran into its job timeout. The wiring in server/startup/listenWithRetry.ts is
 * exercised end to end by that CI step, which now fails if the app does not
 * exit within 30s of SIGTERM.
 */
import { describe, expect, it } from "vitest";

import { stopListenersThenEndPool } from "../server/startup/stopListenersThenEndPool";

function recorder() {
  const order: string[] = [];
  const errors: string[] = [];
  return {
    order,
    errors,
    listener: (name: string, fail = false) => ({
      name,
      stop: async () => {
        if (fail) throw new Error(`${name} failed`);
        order.push(`${name}.stop`);
      },
    }),
    endPool: async () => {
      order.push("pool.end");
    },
    onStopError: (name: string, error: unknown) => {
      errors.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    },
  };
}

describe("graceful shutdown releases LISTEN clients", () => {
  it("stops every listener before ending the pool", async () => {
    const r = recorder();
    await stopListenersThenEndPool([r.listener("fx-relay"), r.listener("ws")], r.endPool, r.onStopError);
    expect(r.order).toEqual(["fx-relay.stop", "ws.stop", "pool.end"]);
    expect(r.errors).toEqual([]);
  });

  it("still stops the others and ends the pool when one listener fails to stop", async () => {
    const r = recorder();
    await stopListenersThenEndPool([r.listener("fx-relay", true), r.listener("ws")], r.endPool, r.onStopError);
    expect(r.order).toEqual(["ws.stop", "pool.end"]);
    expect(r.errors).toEqual(["fx-relay: fx-relay failed"]);
  });

  it("waits for a slow listener before ending the pool", async () => {
    const r = recorder();
    const slow = {
      name: "slow",
      stop: () => new Promise<void>((resolve) => setTimeout(() => (r.order.push("slow.stop"), resolve()), 20)),
    };
    await stopListenersThenEndPool([slow], r.endPool, r.onStopError);
    expect(r.order).toEqual(["slow.stop", "pool.end"]);
  });
});
