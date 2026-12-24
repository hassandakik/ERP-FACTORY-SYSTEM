import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Request } from "express";
import type { RequestDouble } from "./helpers/routeCapture";

type FakeResponse = EventEmitter & {
  statusCode: number;
  headers: Record<string, string>;
  body?: unknown;
  setHeader: (name: string, value: string) => void;
  status: (code: number) => FakeResponse;
  json: (body: unknown) => FakeResponse;
  once: (event: string, listener: (...args: unknown[]) => void) => FakeResponse;
};

function response(): FakeResponse {
  const res = new EventEmitter() as FakeResponse;
  res.statusCode = 200;
  res.headers = {};
  res.setHeader = (name, value) => {
    res.headers[name] = value;
  };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
}

function request(companyId?: number, toDate = "2026-01-01") {
  const req: RequestDouble = {
    session: { currentCompanyId: companyId },
    query: { toDate },
  };
  return req as Request;
}

async function registeredMiddleware() {
  const { registerStatsNetProfitResilience } = await import("../server/routes/stats/statsNetProfitResilience");
  let handler: unknown;
  const app = {
    get: (_path: string, callback: unknown) => {
      handler = callback;
    },
  } as Parameters<typeof registerStatsNetProfitResilience>[0];
  registerStatsNetProfitResilience(app);
  return handler as (req: Request, res: FakeResponse, next: (error?: unknown) => void) => Promise<void>;
}

describe("net-profit resilience middleware", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-01T00:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("passes through when no company is selected and serves a live payload", async () => {
    const middleware = await registeredMiddleware();
    const noCompany = response();
    const next = vi.fn();
    await middleware(request(), noCompany, next);
    expect(next).toHaveBeenCalledWith();

    const res = response();
    const downstream = vi.fn(() => {
      res.status(200).json({ totalIncome: 100, netPosition: 40, source: "live" });
    });
    await middleware(request(101), res, downstream);
    expect(downstream).toHaveBeenCalledTimes(1);
    expect(res.body).toMatchObject({ totalIncome: 100, netPosition: 40 });
    expect(res.headers["X-Financial-Data-Status"]).toBe("live");
    expect(res.headers["Cache-Control"]).toContain("stale-if-error");
  });

  it("returns fresh cached data without invoking the calculation handler", async () => {
    const middleware = await registeredMiddleware();
    const first = response();
    await middleware(request(102), first, () => {
      first.status(200).json({ totalIncome: 12, netPosition: 8 });
    });

    const cached = response();
    const next = vi.fn();
    await middleware(request(102), cached, next);
    expect(next).not.toHaveBeenCalled();
    expect(cached.body).toEqual({ totalIncome: 12, netPosition: 8 });
    expect(cached.headers["X-Financial-Data-Status"]).toBe("cached");
  });

  it("serves stale last-known-good figures when the downstream calculation fails", async () => {
    const middleware = await registeredMiddleware();
    const first = response();
    await middleware(request(103, "2026-02-02"), first, () => {
      first.status(200).json({ totalIncome: 50, netPosition: 11 });
    });
    vi.advanceTimersByTime(31_000);

    const failed = response();
    await middleware(request(103, "2026-02-02"), failed, () => {
      failed.status(500).json({ message: "database unavailable" });
    });
    expect(failed.statusCode).toBe(200);
    expect(failed.body).toMatchObject({
      totalIncome: 50,
      netPosition: 11,
      _dashboardData: { status: "stale", staleAgeSeconds: 31 },
    });
    expect(failed.headers["X-Financial-Data-Status"]).toBe("stale");
  });

  it("deduplicates concurrent calculations and gives followers the resulting payload", async () => {
    const middleware = await registeredMiddleware();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const leaderRes = response();
    let calls = 0;
    const leader = middleware(request(104, "2026-02-03"), leaderRes, async () => {
      calls += 1;
      await gate;
      leaderRes.status(200).json({ totalIncome: 9, netPosition: 3 });
    });

    await Promise.resolve();
    const followerRes = response();
    const follower = middleware(request(104, "2026-02-03"), followerRes, vi.fn());
    await Promise.resolve();
    release();
    await Promise.all([leader, follower]);

    expect(calls).toBe(1);
    expect(followerRes.body).toEqual({ totalIncome: 9, netPosition: 3 });
    expect(followerRes.headers["X-Financial-Data-Status"]).toBe("cached");
  });

  it("never serves or stores a balance-sheet payload for inventory evidence", async () => {
    const middleware = await registeredMiddleware();
    const normal = response();
    await middleware(request(109), normal, () => normal.json({ totalIncome: 12, netPosition: 8 }));

    const evidenceReq = request(109);
    evidenceReq.query.inventoryReconciliation = "1";
    const evidence = response();
    const downstream = vi.fn(() => evidence.status(503).json({ message: "Evidence unavailable" }));
    await middleware(evidenceReq, evidence, downstream);

    expect(downstream).toHaveBeenCalledOnce();
    expect(evidence.statusCode).toBe(503);
    expect(evidence.body).toEqual({ message: "Evidence unavailable" });
    expect(evidence.headers["X-Financial-Data-Status"]).toBeUndefined();
    const cached = response();
    await middleware(request(109), cached, vi.fn());
    expect(cached.body).toEqual({ totalIncome: 12, netPosition: 8 });
  });

  it("recalculates explicit stock-adjustment reads without serving a cached balance", async () => {
    const middleware = await registeredMiddleware();
    const first = response();
    await middleware(request(110), first, () => first.json({ totalIncome: 100, netPosition: 100 }));

    for (const netPosition of [125, 50]) {
      const req = request(110);
      req.query.stockAdjustments = "1";
      const res = response();
      const downstream = vi.fn(() => {
        res.json({ totalIncome: 100, netPosition });
        res.emit("finish");
      });
      await middleware(req, res, downstream);
      expect(downstream).toHaveBeenCalledOnce();
      expect(res.body).toEqual({ totalIncome: 100, netPosition });
      expect(res.headers["Cache-Control"]).toBe("private, no-store");
    }

    const req = request(110);
    req.query.stockAdjustments = "1";
    const failed = response();
    await middleware(req, failed, () => {
      failed.status(503).json({ message: "unavailable" });
      failed.emit("finish");
    });
    expect(failed.statusCode).toBe(503);
    expect(failed.body).toEqual({ message: "unavailable" });
  });

  it("does not fabricate a payload when the first calculation fails without a cache", async () => {
    const middleware = await registeredMiddleware();
    const res = response();
    const next = vi.fn();
    await middleware(request(105), res, () => {
      res.status(500).json({ message: "failed" });
    });
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ message: "failed" });
    expect(next).not.toHaveBeenCalled();
  });

  /** Start a calculation that answers only when `finish` is called with a status and a body. */
  function heldCalculation(middleware: Awaited<ReturnType<typeof registeredMiddleware>>, req: Request) {
    const res = response();
    let started = false;
    const running = middleware(req, res, () => {
      started = true;
    });
    return {
      res,
      running,
      started: () => started,
      finish: (code: number, body: unknown) => res.status(code).json(body),
    };
  }
  const settled = async () => {
    for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
  };

  it("gives a waiting request the last good figures, or its own calculation, when the first one is refused", async () => {
    const middleware = await registeredMiddleware();
    const good = heldCalculation(middleware, request(120));
    await good.running;
    good.finish(200, { totalIncome: 7, netPosition: 5 });
    vi.advanceTimersByTime(31_000);
    const refused = heldCalculation(middleware, request(120));
    await settled();
    const waiting = heldCalculation(middleware, request(120));
    await settled();
    refused.finish(400, { message: "bad date" });
    await waiting.running;
    expect(refused.res.body).toEqual({ message: "bad date" });
    expect(waiting.started()).toBe(false);
    expect(waiting.res.body).toMatchObject({
      netPosition: 5,
      _dashboardData: { status: "stale", staleAgeSeconds: 31 },
    });

    const first = heldCalculation(middleware, request(121));
    await settled();
    const second = heldCalculation(middleware, request(121));
    await settled();
    expect(second.started()).toBe(false);
    first.finish(200, null);
    await second.running;
    expect(second.started()).toBe(true);
    second.finish(200, { totalIncome: 1, netPosition: 2 });
    expect(second.res.body).toEqual({ totalIncome: 1, netPosition: 2 });
  });

  it("runs one calculation at a time and passes the turn on when a reader leaves", async () => {
    const middleware = await registeredMiddleware();
    const running = heldCalculation(middleware, request(130));
    await settled();
    const adjustments = request(131);
    adjustments.query.stockAdjustments = "1";
    const left = heldCalculation(middleware, adjustments);
    Object.assign(left.res, { destroyed: true });
    const twin = heldCalculation(middleware, request(132));
    const other = heldCalculation(middleware, request(132));
    await settled();
    expect([left.started(), twin.started(), other.started()]).toEqual([false, false, false]);
    // The reader of the running calculation closes the page before it is done.
    running.res.emit("close");
    await settled();
    expect([left.started(), twin.started(), other.started()]).toEqual([false, true, false]);
    twin.finish(200, { totalIncome: 3, netPosition: 4 });
    twin.res.emit("close");
    await other.running;
    expect(other.started()).toBe(false);
    expect(other.res.body).toEqual({ totalIncome: 3, netPosition: 4 });
  });

  it("keeps the reconciled figures apart and forgets the oldest of more than 250 answers", async () => {
    const middleware = await registeredMiddleware();
    const answer = async (req: Request, netPosition: number) => {
      const held = heldCalculation(middleware, req);
      await held.running;
      if (held.started()) held.finish(200, { totalIncome: 0, netPosition });
      return { fresh: held.started(), body: held.res.body };
    };
    const reconciled = request(140);
    reconciled.query.reconcile = "1";
    delete reconciled.query.toDate;
    await answer(request(140), 1);
    expect(await answer(reconciled, 2)).toEqual({ fresh: true, body: { totalIncome: 0, netPosition: 2 } });
    expect((await answer(request(140), 9)).body).toMatchObject({ netPosition: 1 });
    for (let company = 1000; company < 1250; company += 1) {
      vi.advanceTimersByTime(1);
      await answer(request(company), company);
    }
    expect((await answer(request(1249), 0)).fresh).toBe(false);
    expect((await answer(request(140), 9)).fresh).toBe(true);
  });
});
