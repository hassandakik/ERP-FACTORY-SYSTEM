/** Request/response doubles shared by the read microcache tests. */
export function makeRequest(overrides: Record<string, unknown> = {}) {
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

export function makeResponse(statusCode = 200) {
  const listeners = new Map<string, (() => void)[]>();
  return {
    statusCode,
    sentBody: undefined as unknown,
    jsonBody: undefined as unknown,
    ended: false,
    headers: {} as Record<string, string>,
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
      for (const listener of listeners.get(event) ?? []) listener();
      listeners.delete(event);
      return this;
    },
  };
}

export function storeJson(middleware: unknown, request: unknown, response: unknown, body: unknown) {
  middleware(request, response, () => response.json(body));
}
