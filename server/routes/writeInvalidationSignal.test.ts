import { EventEmitter } from "node:events";

import type { NextFunction, Request, Response } from "express";
import type { SessionData } from "express-session";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { classifyRealtimeWrite } from "../../shared/realtimeInvalidation";

const broadcast = vi.hoisted(() => vi.fn());
vi.mock("../wsServer", () => ({ broadcast }));

import { registerWriteInvalidationSignal } from "./writeInvalidationSignal";

type Middleware = (req: Request, res: Response, next: NextFunction) => void;

function mountedMiddleware(): Middleware {
  const use = vi.fn();
  registerWriteInvalidationSignal({ use });
  expect(use).toHaveBeenCalledTimes(1);
  return use.mock.calls[0][0] as Middleware;
}

function respond(
  middleware: Middleware,
  {
    method,
    url,
    statusCode = 200,
    body = {},
    headers = {},
    session = { currentCompanyId: 42 },
    onRequest,
  }: {
    method: string;
    url: string;
    statusCode?: number;
    body?: unknown;
    headers?: Request["headers"];
    session?: Partial<SessionData> | undefined;
    onRequest?: (session: Partial<SessionData> | undefined) => void;
  }
) {
  const req = { method, originalUrl: url, url, body, headers, session } as Request;
  const response = Object.assign(new EventEmitter(), { statusCode });
  const res = response as Response;
  const next = vi.fn();
  middleware(req, res, next);
  expect(next).toHaveBeenCalledOnce();
  onRequest?.(session);
  response.emit("finish");
}

describe("registerWriteInvalidationSignal", () => {
  beforeEach(() => broadcast.mockReset());

  it("broadcasts the classified invalidation, scoped to the active company, after a successful write", () => {
    const middleware = mountedMiddleware();
    respond(middleware, { method: "POST", url: "/api/stock-transfers", body: { fromLocationId: 3 } });

    expect(broadcast).toHaveBeenCalledOnce();
    expect(broadcast).toHaveBeenCalledWith(
      { type: "invalidate", ...classifyRealtimeWrite("/api/stock-transfers", { fromLocationId: 3 }) },
      { companyId: 42, excludeRealtimeClientId: null }
    );
  });

  it("stays silent for reads, failed writes and presence heartbeats", () => {
    const middleware = mountedMiddleware();
    respond(middleware, { method: "GET", url: "/api/stock-transfers" });
    respond(middleware, { method: "POST", url: "/api/stock-transfers", statusCode: 422 });
    respond(middleware, { method: "POST", url: "/api/user-presence" });

    expect(broadcast).not.toHaveBeenCalled();
  });

  it("skips the echo only to the tab that scanned a loading bale", () => {
    const middleware = mountedMiddleware();
    const headers = { "x-realtime-client-id": "  tab-1  " };
    respond(middleware, { method: "POST", url: "/api/factory/customer-orders/9/bales", headers });
    respond(middleware, { method: "POST", url: "/api/stock-transfers", headers });

    expect(broadcast.mock.calls.map(([, options]) => options.excludeRealtimeClientId)).toEqual(["tab-1", null]);
  });

  it("sends a company-less write such as a company switch only to the user's own sockets", () => {
    const middleware = mountedMiddleware();
    respond(middleware, {
      method: "POST",
      url: "/api/auth/set-company",
      session: {},
      onRequest: (session) => Object.assign(session ?? {}, { userId: 7 }),
    });

    expect(broadcast).toHaveBeenCalledOnce();
    const [, options] = broadcast.mock.calls[0];
    expect(options).toEqual({ userIds: ["7"], excludeRealtimeClientId: null });
    expect(options).not.toHaveProperty("companyId");
  });

  it("never broadcasts a company switch to the other users of the old or new company", () => {
    const middleware = mountedMiddleware();
    respond(middleware, {
      method: "POST",
      url: "/api/auth/set-company",
      session: {},
      onRequest: (session) => Object.assign(session ?? {}, { userId: 7, currentCompanyId: 5 }),
    });
    respond(middleware, {
      method: "POST",
      url: "/api/auth/set-company",
      session: { userId: "7", currentCompanyId: 42 },
      onRequest: (session) => Object.assign(session ?? {}, { currentCompanyId: 5 }),
    });

    expect(broadcast).toHaveBeenCalledTimes(2);
    for (const [message, options] of broadcast.mock.calls) {
      expect(message).toEqual({ type: "invalidate", ...classifyRealtimeWrite("/api/auth/set-company", {}) });
      expect(options).toEqual({ userIds: ["7"], excludeRealtimeClientId: null });
    }
  });

  it("never broadcasts a write that has neither a company nor a user", () => {
    const middleware = mountedMiddleware();
    respond(middleware, { method: "POST", url: "/api/auth/set-company", session: {} });

    expect(broadcast).not.toHaveBeenCalled();
  });

  it("does not broadcast a login, which changes no data another session shows", () => {
    const middleware = mountedMiddleware();
    respond(middleware, {
      method: "POST",
      url: "/api/auth/login",
      session: {},
      onRequest: (session) => Object.assign(session ?? {}, { userId: 7, currentCompanyId: 5 }),
    });

    expect(broadcast).not.toHaveBeenCalled();
  });
});
