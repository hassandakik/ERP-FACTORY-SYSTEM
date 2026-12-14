import type { Express, NextFunction, Request, Response } from "express";

/**
 * Typed Express stand-ins for route-registration tests: every
 * `app.<method>(path, ...handlers)` call is recorded under "METHOD path" so a
 * test can pull a handler chain back out and call it with its own doubles.
 */
export type RouteHandler = (req: Request, res: Response, next?: NextFunction) => unknown;

const ROUTE_METHODS = ["get", "post", "put", "patch", "delete"] as const;

export function createRouteRecorderApp(): { app: Express; routes: Map<string, RouteHandler[]> } {
  const routes = new Map<string, RouteHandler[]>();
  const app: Partial<Express> = {};
  for (const method of ROUTE_METHODS) {
    const register = (path: unknown, ...handlers: RouteHandler[]): Express => {
      routes.set(`${method.toUpperCase()} ${String(path)}`, handlers);
      return app as Express;
    };
    Object.assign(app, { [method]: register });
  }
  return { app: app as Express, routes };
}

/** A response double that also records the last body passed to json/send. */
export type BodyResponse = Response & { body: unknown };

/**
 * Wrap a partial response double so it can be handed to handlers typed for
 * Express's Response while keeping the extra recorder fields typed.
 */
export function withResponseExtras<TExtra extends object>(
  base: Partial<Response>,
  extra: TExtra
): Response & TExtra {
  return Object.assign(base as Response, extra);
}
