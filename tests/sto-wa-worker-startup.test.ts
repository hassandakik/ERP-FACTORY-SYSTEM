/**
 * The Stock Transfer Order WhatsApp approval workers at server start-up and
 * shutdown: the start-up step the server runs once it is listening schedules
 * both workers only with production activation and their own switches on,
 * runs each worker's first sweep immediately, keeps the interval timers from
 * holding the process open, and graceful shutdown clears both timers before it
 * closes the database pool. The pool is replaced by a recorder, so the sweeps
 * are observed without touching other suites' rows.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const queries: string[] = [];
  const order: string[] = [];
  return {
    queries,
    order,
    end: vi.fn(async () => {
      order.push("pool.end");
    }),
  };
});

vi.mock("../server/db", () => ({
  db: {},
  pool: {
    query: vi.fn(async (text: unknown) => {
      h.queries.push(String(text));
      return { rows: [], rowCount: 0 };
    }),
    connect: vi.fn(async () => {
      throw new Error("not available in this test");
    }),
    end: h.end,
  },
}));

import {
  startStockTransferOrderWaWorkers,
  stopStockTransferOrderWaWorkers,
} from "../server/startup/stockTransferOrderWaWorkers";
import { registerGracefulShutdown } from "../server/startup/listenWithRetry";

const SWEEP_MS = 20_000;
const FLAGS = [
  "STO_WA_PRODUCTION_ACTIVATED",
  "STO_WA_APPROVAL_EXECUTION_ENABLED",
  "STO_WA_DELIVERY_ENABLED",
  "ENABLE_SCHEDULERS",
] as const;
const saved = Object.fromEntries(FLAGS.map((name) => [name, process.env[name]]));

function setFlags(flags: Partial<Record<(typeof FLAGS)[number], string>>) {
  for (const name of FLAGS) {
    if (flags[name] === undefined) delete process.env[name];
    else process.env[name] = flags[name];
  }
}

/** The worker interval timers created through `spy` since it was installed. */
function sweepTimers(spy: { mock: { calls: unknown[][]; results: Array<{ value: unknown }> } }) {
  return spy.mock.calls
    .map((call, index) => ({ delay: call[1], timer: spy.mock.results[index]?.value as NodeJS.Timeout }))
    .filter((entry) => entry.delay === SWEEP_MS)
    .map((entry) => entry.timer);
}

const DECISION_SCAN = "FROM stock_transfer_order_approval_batches b WHERE b.status='requested'";
const DELIVERY_SCAN = "FROM stock_transfer_order_approval_deliveries d";

beforeEach(() => {
  h.queries.length = 0;
  h.order.length = 0;
});

afterEach(() => {
  stopStockTransferOrderWaWorkers();
  setFlags(saved);
  vi.restoreAllMocks();
});

describe("STO WhatsApp workers at start-up", () => {
  it("starts both workers once, runs their first sweep, and never holds the process open", async () => {
    setFlags({ STO_WA_PRODUCTION_ACTIVATED: "true" });
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    startStockTransferOrderWaWorkers();
    startStockTransferOrderWaWorkers();

    const timers = sweepTimers(setIntervalSpy);
    expect(timers).toHaveLength(2);
    for (const timer of timers) expect(timer.hasRef()).toBe(false);
    await vi.waitFor(() => {
      expect(h.queries.some((text) => text.includes(DECISION_SCAN))).toBe(true);
      expect(h.queries.some((text) => text.includes(DELIVERY_SCAN))).toBe(true);
    });
  });

  it.each([
    ["without production activation", {}, 0],
    ["with schedulers switched off", { STO_WA_PRODUCTION_ACTIVATED: "true", ENABLE_SCHEDULERS: "false" }, 0],
    [
      "with only the delivery kill switch on",
      { STO_WA_PRODUCTION_ACTIVATED: "true", STO_WA_DELIVERY_ENABLED: "false" },
      1,
    ],
    [
      "with only the decision kill switch on",
      { STO_WA_PRODUCTION_ACTIVATED: "true", STO_WA_APPROVAL_EXECUTION_ENABLED: "false" },
      1,
    ],
  ] as const)("schedules only the enabled workers %s", async (_label, flags, expected) => {
    setFlags(flags);
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    startStockTransferOrderWaWorkers();
    expect(sweepTimers(setIntervalSpy)).toHaveLength(expected);
    if (expected === 0) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(h.queries).toEqual([]);
    }
  });
});

describe("STO WhatsApp workers at shutdown", () => {
  it("clears both worker timers before the pool closes", async () => {
    setFlags({ STO_WA_PRODUCTION_ACTIVATED: "true" });
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    startStockTransferOrderWaWorkers();
    const timers = sweepTimers(setIntervalSpy);
    expect(timers).toHaveLength(2);

    const clearIntervalSpy = vi.spyOn(globalThis, "clearInterval").mockImplementation((timer) => {
      if (timers.includes(timer as NodeJS.Timeout)) h.order.push("clearInterval");
      return clearTimeout(timer as NodeJS.Timeout);
    });
    const exit = vi.spyOn(process, "exit").mockImplementation((() => undefined) as typeof process.exit);
    const before = new Set([...process.listeners("SIGTERM"), ...process.listeners("SIGINT")]);
    registerGracefulShutdown();
    const added = (signal: "SIGTERM" | "SIGINT") => process.listeners(signal).filter((fn) => !before.has(fn));
    try {
      process.emit("SIGTERM");
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0));
      expect(h.order).toEqual(["clearInterval", "clearInterval", "pool.end"]);
      expect(clearIntervalSpy).toHaveBeenCalledTimes(2);

      // Both workers are stopped: a new start schedules them again.
      startStockTransferOrderWaWorkers();
      expect(sweepTimers(setIntervalSpy)).toHaveLength(4);
    } finally {
      for (const signal of ["SIGTERM", "SIGINT"] as const) {
        for (const listener of added(signal)) process.removeListener(signal, listener);
      }
    }
  });
});
