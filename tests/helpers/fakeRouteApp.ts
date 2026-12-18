import type { IncomingHttpHeaders } from "node:http";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import type { SessionData } from "express-session";

/** A handler as Express keeps it on a registered route. */
export type RegisteredHandler = (req: Request, res: Response, next: NextFunction) => unknown;

/**
 * The request members a route test sets. Typed with Express's own member
 * types, so a value of this type converts to `Request` with a single `as`.
 */
export interface RequestDouble {
  params?: Request["params"];
  query?: Request["query"];
  headers?: Request["headers"];
  body?: Request["body"];
  session?: Partial<SessionData> | Record<string, unknown>;
  user?: Partial<NonNullable<Request["user"]>> | Record<string, unknown>;
  method?: string;
  path?: string;
  originalUrl?: string;
  url?: string;
  ip?: string;
  get?: Request["get"];
  header?: Request["header"];
}

/**
 * The response members a route test provides. Members carry Express's own
 * types (a bare `vi.fn()` fits any of them), so a value of this type converts
 * to `Response` with a single `as`.
 */
export type ResponseDouble = Partial<
  Pick<
    Response,
    | "status"
    | "json"
    | "send"
    | "set"
    | "setHeader"
    | "getHeader"
    | "removeHeader"
    | "header"
    | "type"
    | "contentType"
    | "attachment"
    | "end"
    | "write"
    | "sendStatus"
    | "redirect"
    | "cookie"
    | "clearCookie"
    | "on"
    | "once"
    | "locals"
    | "headersSent"
    | "statusCode"
  >
>;

/** A registered route handler, called the way route tests call it: request and response doubles. */
export type RouteTestHandler = (req: RequestDouble, res: ResponseDouble, next?: NextFunction) => unknown;

/** Wraps a registered handler for a test; without a `next` argument, a call to `next` fails the test. */
export function routeTestHandler(handler: RegisteredHandler): RouteTestHandler {
  const unexpectedNext: NextFunction = () => {
    throw new Error("unexpected next() from the route handler");
  };
  return (req, res, next = unexpectedNext) => handler(req as Request, res as Response, next);
}

/** The route handler proper (last in each chain) of every route `register` adds, keyed "METHOD path". */
export function captureRouteHandlers(register: (app: Express) => void): Map<string, RouteTestHandler> {
  const handlers = new Map<string, RouteTestHandler>();
  for (const [key, chain] of captureRoutes(register)) {
    const handler = chain.at(-1);
    if (handler) handlers.set(key, routeTestHandler(handler));
  }
  return handlers;
}

/**
 * Registers routes on a real Express app and reads back every
 * `app.<method>(path, ...handlers)` chain from its router, keyed "METHOD path",
 * so a test can invoke one chain directly with its own request and response.
 * A path registered twice keeps the later chain.
 */
export function captureRoutes(register: (app: Express) => void): Map<string, RegisteredHandler[]> {
  const app = express();
  register(app);
  return registeredRoutes(app);
}

/** Every route chain registered on `app`, keyed "METHOD path". */
export function registeredRoutes(app: Express): Map<string, RegisteredHandler[]> {
  const chains = new Map<string, RegisteredHandler[]>();
  for (const layer of app.router.stack) {
    const route = layer.route;
    if (!route) continue;
    const byMethod = new Map<string, RegisteredHandler[]>();
    for (const step of route.stack) {
      const key = `${step.method.toUpperCase()} ${route.path}`;
      byMethod.set(key, [...(byMethod.get(key) ?? []), step.handle]);
    }
    for (const [key, chain] of byMethod) chains.set(key, chain);
  }
  return chains;
}

/** Middleware registered with `app.use(handler)`, in order. */
export function registeredMiddleware(app: Express): RegisteredHandler[] {
  return app.router.stack.filter((layer) => !layer.route).map((layer) => layer.handle);
}

/** The last handler of a registered chain (the route handler proper). */
export function routeHandler(routes: Map<string, RegisteredHandler[]>, key: string): RegisteredHandler {
  const handler = routes.get(key)?.at(-1);
  if (!handler) throw new Error(`route not registered: ${key}`);
  return handler;
}

/**
 * Minimal Express stand-in for route-level integration tests: `app` records
 * every registered handler chain, and `call` runs one chain (middleware, then
 * the handler) with a factory session for the fixture's company.
 */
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
  headers?: IncomingHttpHeaders;
  session?: Record<string, unknown>;
  [key: string]: unknown;
}

interface FakeRouteResponse {
  status(code: number): FakeRouteResponse;
  json(value: unknown): FakeRouteResponse;
  set(...args: unknown[]): FakeRouteResponse;
  setHeader(...args: unknown[]): FakeRouteResponse;
}

export function createFakeRouteApp(fixture: () => { companyId: number; today: string }) {
  const app = express();

  async function call<TBody = FakeRouteBody>(route: string, req: FakeRouteRequest) {
    const handlers = registeredRoutes(app).get(route);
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
    const headers: IncomingHttpHeaders = { "x-client-date": today, ...(req.headers ?? {}) };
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
      await handler(request as Request, res as Response, () => {
        next = true;
      });
      if (index < handlers.length - 1 && !next) break;
    }
    return { statusCode, body: body as TBody };
  }

  return { app, call };
}
