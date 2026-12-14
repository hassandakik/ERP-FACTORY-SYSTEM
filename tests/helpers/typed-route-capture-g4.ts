import type { Express } from "express";

/**
 * A stand-in Express app for route registrars under test: every
 * `app.<method>(path, ...handlers)` call is reported to `onRoute` instead of
 * being mounted, so a test can pull out the handler chain and call it directly.
 */
export function createCapturingApp(onRoute: (method: string, path: string, handlers: unknown[]) => void): Express {
  const target: Partial<Express> = {};
  return new Proxy(target, {
    get: (_target, prop) =>
      typeof prop === "string"
        ? (path: unknown, ...handlers: unknown[]) => {
            if (typeof path === "string") onRoute(prop, path, handlers);
          }
        : undefined,
  }) as Express;
}

/** Any subset of `T`'s members, each with whatever value the test double needs. */
export type StandIn<T> = { [K in keyof T]?: unknown };

/**
 * Types a test double as the large infrastructure object it replaces (a
 * database transaction, a PDF document, ...). Only the members the code under
 * test touches are supplied, and the compiler still rejects a member name the
 * real type does not have.
 */
export function standIn<T>(fields: StandIn<T>): T {
  return fields as T;
}
