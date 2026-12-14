import type { Express, Request, Response } from "express";
import type { SessionData } from "express-session";

/**
 * Minimal typed Express stand-in for route-registration tests: every
 * `app.<method>(path, ...handlers)` call is recorded under "METHOD path" so a
 * test can pull a handler chain back out and invoke it with its own doubles.
 */
export type CapturedRoutes = Map<string, unknown[]>;

/** One `app.<method>(path, ...handlers)` call, in registration order. */
export interface CapturedRegistration {
  method: string;
  path: string;
  handlers: unknown[];
}

const METHODS = ["get", "post", "put", "patch", "delete"] as const;

export function createRouteCaptureApp(): {
  app: Express;
  routes: CapturedRoutes;
  registrations: CapturedRegistration[];
} {
  const routes: CapturedRoutes = new Map();
  const registrations: CapturedRegistration[] = [];
  const app: Partial<Express> = {};
  const register =
    (method: string) =>
    (path: unknown, ...handlers: unknown[]): Express => {
      routes.set(`${method.toUpperCase()} ${String(path)}`, handlers);
      registrations.push({ method: method.toUpperCase(), path: String(path), handlers });
      return app as Express;
    };
  for (const method of METHODS) app[method] = register(method);
  return { app: app as Express, routes, registrations };
}

/** Last handler of a recorded chain (the route handler proper), typed by the caller. */
export function capturedHandler<THandler>(routes: CapturedRoutes, key: string): THandler {
  const chain = routes.get(key);
  if (!chain || chain.length === 0) throw new Error(`route not registered: ${key}`);
  return chain[chain.length - 1] as THandler;
}

/**
 * Request fixture accepted by {@link asRequest}: any subset of Express's
 * request plus a plain session object (the real session also carries the
 * express-session store methods, which handlers under test never call).
 */
export type RequestFixture = Omit<Partial<Request>, "session"> & { session?: Partial<SessionData> };

/** Present a partial request fixture to a handler typed for Express's Request. */
export function asRequest(fixture: RequestFixture): Request {
  return fixture as Request;
}

/** Present a partial response double to a handler typed for Express's Response. */
export function asResponse(double: Partial<Response>): Response {
  return double as Response;
}
