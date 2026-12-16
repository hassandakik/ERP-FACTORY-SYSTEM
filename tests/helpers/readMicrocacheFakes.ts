// Shared express fakes for the read microcache tests (server/routes/performance).
import type { Request, RequestHandler, Response } from "express";

// The handlers under test expect express Request/Response. These lightweight
// fakes carry only the fields the middleware reads, plus the extra capture
// fields the assertions inspect, presented once as the real types.
export type MockResponse = Response & {
  sentBody: unknown;
  jsonBody: unknown;
  ended: boolean;
  headers: Record<string, string>;
};

export function makeRequest(overrides: Record<string, unknown> = {}): Request {
  return {
    method: "GET",
    path: "/api/accounts/all",
    originalUrl: "/api/accounts/all?startDate=2026-07-01",
    headers: {},
    query: {},
    body: undefined,
    session: {
      userId: "7",
      currentCompanyId: 3,
      currentRole: "Admin",
      currentLocationId: 2,
      currentPOSStation: 1,
    },
    ...overrides,
  } as Request;
}

export function makeResponse(statusCode = 200) {
  const listeners = new Map<string, (() => void)[]>();
  const response = {
    statusCode,
    sentBody: undefined as unknown,
    jsonBody: undefined as unknown,
    ended: false,
    headers: {} as Record<string, string>,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    type(_contentType?: string) {
      return this;
    },
    setHeader(name: string, value: string) {
      this.headers[name] = value;
      return this;
    },
    getHeaders() {
      return { ...this.headers };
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
    once(event: string, listener: () => void) {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      return this;
    },
    emit(event: string) {
      const pending = listeners.get(event) ?? [];
      for (const listener of pending) listener();
      listeners.delete(event);
      return pending.length > 0;
    },
  };
  return response as MockResponse;
}

export function storeJson(middleware: RequestHandler, request: Request, response: MockResponse, body: unknown) {
  middleware(request, response, () => response.json(body));
}
