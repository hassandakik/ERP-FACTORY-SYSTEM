import type { Express } from "express";
import { vi } from "vitest";

/**
 * A stand-in Express app for route registrars under test: every
 * `app.<method>(path, ...handlers)` call is reported to `onRoute` instead of
 * being mounted, so a test can pull out the handler chain and call it directly.
 */
export function createRouteCaptureApp(
  onRoute: (method: string, path: string, handlers: unknown[]) => void
): Express {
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

/** A recorded response: the status and JSON body a handler produced. */
export interface ResponseDouble {
  statusCode: number;
  body: unknown;
  status: (code: number) => ResponseDouble;
  json: (body: unknown) => ResponseDouble;
}

export function createResponseDouble(): ResponseDouble {
  const res: ResponseDouble = {
    statusCode: 200,
    body: undefined,
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      res.body = body;
      return res;
    }),
  };
  return res;
}
