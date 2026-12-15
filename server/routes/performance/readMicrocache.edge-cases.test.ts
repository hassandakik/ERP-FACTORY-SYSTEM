import type { IncomingHttpHeaders } from "node:http";
import { describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import { createReadMicrocacheMiddleware } from "./readMicrocache";

/** The request members the microcache reads; the session keeps the numeric user id these fixtures use. */
interface FakeRequest {
  method: string;
  path: string;
  originalUrl: string;
  headers: IncomingHttpHeaders;
  query: Request["query"];
  body?: unknown;
  session: {
    userId?: string | number;
    currentCompanyId?: number | null;
    factoryCompanyId?: number | null;
    currentRole?: string;
    currentLocationId?: number | null;
    currentPOSStation?: number | null;
  };
}

/** The response members the microcache touches, plus what was sent through them. */
interface FakeResponse {
  statusCode: number;
  sentBody?: unknown;
  jsonBody?: unknown;
  ended?: boolean;
  headers?: Record<string, string>;
  status(code: number): FakeResponse;
  type(contentType: string): FakeResponse;
  setHeader(name: string, value: string): FakeResponse;
  send(body: unknown): FakeResponse;
  json(body: unknown): FakeResponse;
  end(): FakeResponse;
}

interface RecordedResponse extends FakeResponse {
  sentBody: unknown;
  jsonBody: unknown;
  ended: boolean;
  headers: Record<string, string>;
}

function makeRequest(overrides: Partial<FakeRequest> = {}): FakeRequest {
  return {
    method: "GET",
    path: "/api/accounts/all",
    originalUrl: "/api/accounts/all?startDate=2026-07-01",
    headers: {},
    query: {},
    body: undefined,
    session: {
      userId: 7,
      currentCompanyId: 3,
      factoryCompanyId: null,
      currentRole: "Admin",
      currentLocationId: 2,
      currentPOSStation: 1,
    },
    ...overrides,
  };
}

function makeResponse(statusCode = 200): RecordedResponse {
  return {
    statusCode,
    sentBody: undefined,
    jsonBody: undefined,
    ended: false,
    headers: {},
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    type() {
      return this;
    },
    setHeader(name: string, value: string) {
      this.headers[name] = value;
      return this;
    },
    send(body: unknown) {
      this.sentBody = body;
      return this;
    },
    json(body: unknown) {
      this.jsonBody = body;
      return this;
    },
    end() {
      this.ended = true;
      return this;
    },
  };
}

/** Runs the middleware with the fakes standing in for express's request and response. */
function invoke(
  middleware: ReturnType<typeof createReadMicrocacheMiddleware>,
  request: FakeRequest,
  response: FakeResponse,
  next: NextFunction
) {
  return middleware(request as Request, response as Response, next);
}

describe("read microcache edge cases", () => {
  it("returns 304 after an expired entry recomputes to the same representation", () => {
    let currentTime = 1_000;
    const middleware = createReadMicrocacheMiddleware({ ttlMs: 10, now: () => currentTime });
    const firstResponse = makeResponse();
    invoke(middleware, makeRequest(), firstResponse, () => firstResponse.json({ total: 12 }));

    currentTime = 1_011;
    const secondResponse = makeResponse();
    const secondNext = vi.fn(() => secondResponse.json({ total: 12 }));
    invoke(
      middleware,
      makeRequest({ headers: { "if-none-match": firstResponse.headers.ETag } }),
      secondResponse,
      secondNext
    );

    expect(secondNext).toHaveBeenCalledOnce();
    expect(secondResponse.statusCode).toBe(304);
    expect(secondResponse.ended).toBe(true);
    expect(secondResponse.jsonBody).toBeUndefined();
    expect(secondResponse.headers["X-ERP-Read-Cache"]).toBe("REVALIDATED");
  });

  it("does not route binary barcode responses through the JSON cache", () => {
    const middleware = createReadMicrocacheMiddleware();
    const request = makeRequest({
      path: "/api/barcode/ABC123",
      originalUrl: "/api/barcode/ABC123",
    });
    const firstNext = vi.fn();
    const secondNext = vi.fn();

    invoke(middleware, request, makeResponse(), firstNext);
    invoke(middleware, request, makeResponse(), secondNext);

    expect(firstNext).toHaveBeenCalledOnce();
    expect(secondNext).toHaveBeenCalledOnce();
  });

  it("fails open when shared invalidation coordination is unavailable", () => {
    const middleware = createReadMicrocacheMiddleware({ cacheEnabled: () => false });
    const request = makeRequest();
    const firstNext = vi.fn();
    const secondNext = vi.fn();

    invoke(middleware, request, makeResponse(), firstNext);
    invoke(middleware, request, makeResponse(), secondNext);

    expect(firstNext).toHaveBeenCalledOnce();
    expect(secondNext).toHaveBeenCalledOnce();
  });
});
