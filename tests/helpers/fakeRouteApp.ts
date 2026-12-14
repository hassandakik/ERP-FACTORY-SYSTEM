/**
 * Minimal Express stand-in for route-level integration tests: `app` records
 * every registered handler chain, and `call` runs one chain (middleware, then
 * the handler) with a factory session for the fixture's company.
 */
type Handler = (req: unknown, res: unknown, next?: () => unknown) => Promise<unknown> | unknown;

/** A row of a list in a route response, as the route tests read it. */
export interface FakeRouteRow {
  id: number;
  code: string;
  value: number;
  [key: string]: unknown;
}

/**
 * The JSON body a route answered with. Fields the route tests dereference are
 * named; everything else stays `unknown`. Pass a type argument to `call` for a
 * precise shape.
 */
export interface FakeRouteBody {
  message?: string;
  code?: string;
  id: number;
  planHash: string;
  runId: number;
  bales: FakeRouteRow[];
  details: FakeRouteRow[];
  totals: { total: string | number; finishedChange: string | number };
  forUs: { accounts: FakeRouteRow[] };
  [key: string]: unknown;
}

export interface FakeRouteRequest {
  headers?: Record<string, string>;
  session?: Record<string, unknown>;
  [key: string]: unknown;
}

interface FakeRouteResponse {
  status(code: number): FakeRouteResponse;
  json(value: unknown): FakeRouteResponse;
  set(): FakeRouteResponse;
  setHeader(): FakeRouteResponse;
}

export function createFakeRouteApp(fixture: () => { companyId: number; today: string }) {
  const routes = new Map<string, Handler[]>();
  const app = new Proxy(
    {},
    {
      get:
        (_target, method: string) =>
        (path: unknown, ...handlers: Handler[]) => {
          if (typeof path === "string") routes.set(`${method.toUpperCase()} ${path}`, handlers);
        },
    }
  ) as never;

  async function call<TBody = FakeRouteBody>(route: string, req: FakeRouteRequest) {
    const handlers = routes.get(route);
    if (!handlers) throw new Error(`route not registered: ${route}`);
    const { companyId, today } = fixture();
    const [method, path] = route.split(" ");
    let statusCode = 200;
    let body: TBody | undefined;
    const res: FakeRouteResponse = {
      status(code: number) {
        statusCode = code;
        return res;
      },
      json(value: unknown) {
        body = value as TBody;
        return res;
      },
      set: () => res,
      setHeader: () => res,
    };
    const headers: Record<string, string> = { "x-client-date": today, ...(req.headers ?? {}) };
    const request = {
      method,
      path,
      originalUrl: path,
      params: {},
      query: {},
      body: {},
      get: (name: string) => headers[name.toLowerCase()],
      header: (name: string) => headers[name.toLowerCase()],
      ...req,
      headers,
      session: {
        factoryCompanyId: companyId,
        currentCompanyId: companyId,
        userId: "1",
        username: "owner",
        ...req.session,
      },
    };
    // Middleware (requireRole) then the handler.
    for (const [index, handler] of handlers.entries()) {
      let next = false;
      await handler(request, res, () => {
        next = true;
      });
      if (index < handlers.length - 1 && !next) break;
    }
    return { statusCode, body: body as TBody };
  }

  return { app, call };
}
