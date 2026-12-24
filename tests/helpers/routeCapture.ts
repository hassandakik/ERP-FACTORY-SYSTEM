import express, { type Express, type NextFunction, type Request, type Response } from "express";
import type { SessionData } from "express-session";

/**
 * Route-registration test support built on a real Express app.
 *
 * Production `register*Routes(app)` functions are handed a genuine `express()`
 * app; the routes they mount are then read back from `app.router.stack`
 * through Express's public `ILayer`/`IRoute` types, so every handler keeps the
 * signature Express itself gives it.
 */
export type RouteHandle = (req: Request, res: Response, next: NextFunction) => unknown;

/** One mounted route: the method, its path and its handler chain in order. */
export interface RegisteredRoute {
  method: string;
  path: string;
  handlers: RouteHandle[];
}

/**
 * Express always gives a handler the request's URL, and the active company
 * depends on it. A request double without one gets the path of its route.
 */
function withRouteUrl(handle: RouteHandle, path: unknown): RouteHandle {
  if (typeof path !== "string") return handle;
  return (req, res, next) => {
    if (!req.originalUrl && !req.path) req.originalUrl = path;
    return handle(req, res, next);
  };
}

/** Every route mounted on `app`, in registration order (one entry per method). */
export function registeredRoutes(app: Express): RegisteredRoute[] {
  const routes: RegisteredRoute[] = [];
  for (const layer of app.router.stack) {
    const route = layer.route;
    if (!route) continue;
    const byMethod = new Map<string, RouteHandle[]>();
    for (const routeLayer of route.stack) {
      const method = (routeLayer.method ?? "all").toUpperCase();
      const chain = byMethod.get(method) ?? [];
      chain.push(routeLayer.handle);
      byMethod.set(method, chain);
    }
    for (const [method, chain] of byMethod) {
      const handlers = chain.map((handle, index) =>
        index === chain.length - 1 ? withRouteUrl(handle, route.path) : handle
      );
      routes.push({ method, path: route.path, handlers });
    }
  }
  return routes;
}

/** Calls `register` with a fresh real Express app and returns that app. */
export function appWithRoutes(register: (app: Express) => void): Express {
  const app = express();
  register(app);
  return app;
}

/** Handler chains keyed by `"METHOD path"`; a later registration of the same key wins. */
export function routeChains(app: Express): Map<string, RouteHandle[]> {
  const chains = new Map<string, RouteHandle[]>();
  for (const route of registeredRoutes(app)) chains.set(`${route.method} ${route.path}`, route.handlers);
  return chains;
}

/** The final handler (the route handler proper) of the chain registered under `key`. */
export function routeHandler(app: Express, key: string): RouteHandle {
  const handler = routeChains(app).get(key)?.at(-1);
  if (!handler) throw new Error(`route not registered: ${key}`);
  return handler;
}

/**
 * Shape of a request test double: any subset of Express's request, with a
 * plain session object and a partial user (the real session also carries the
 * express-session store methods, and the real user every column, which
 * handlers under test never read). Express's `Request` is assignable to this
 * type, so a value of it can be asserted to `Request` directly at the call site.
 */
export type RequestDouble = Omit<Partial<Request>, "session" | "user"> & {
  session?: Partial<SessionData>;
  user?: Partial<NonNullable<Request["user"]>>;
};
