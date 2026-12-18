import type { Express, Request, RequestHandler, Response } from "express";
import { captureRoutes } from "./fakeRouteApp";

/** Exercise registered business handlers without opening a listener or database. */
export function notificationRouteHarness(register: (app: Express) => void) {
  const routes = captureRoutes(register);
  return (method: string, path: string, input: Partial<Request> = {}) => {
    const handler = routes.get(`${method} ${path}`)?.at(-1);
    if (!handler) throw new Error(`Unregistered route: ${method} ${path}`);
    return runNotificationHandler(handler, input);
  };
}

export function runNotificationHandler(handler: RequestHandler, input: Partial<Request> = {}) {
  const req = {
    session: { currentCompanyId: 4, userId: "operator-1", username: "operator" },
    user: { id: "operator-1", role: "Admin" },
    body: {},
    params: {},
    headers: {},
    get: () => undefined,
    ...input,
  } as Request;
  return new Promise<{ status: number; body: unknown }>((resolve, reject) => {
    let status = 200;
    interface CollectingResponse {
      status(code: number): CollectingResponse;
      json(body: unknown): CollectingResponse;
      set(...args: unknown[]): CollectingResponse;
      setHeader(...args: unknown[]): CollectingResponse;
    }
    const collector: CollectingResponse = {
      status(code: number) {
        status = code;
        return collector;
      },
      json(body: unknown) {
        resolve({ status, body });
        return collector;
      },
      set() {
        return collector;
      },
      setHeader() {
        return collector;
      },
    };
    const res = collector as Response;
    Promise.resolve(handler(req, res, (error?: unknown) => reject(error ?? new Error("Unexpected next()")))).catch(
      reject
    );
  });
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}
