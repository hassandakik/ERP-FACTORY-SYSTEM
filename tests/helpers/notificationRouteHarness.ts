import type { Express, Request, RequestHandler, Response } from "express";

/** Exercise registered business handlers without opening a listener or database. */
export function notificationRouteHarness(register: (app: Express) => void) {
  const handlers = new Map<string, RequestHandler>();
  const route =
    (method: string) =>
    (path: string, ...middleware: RequestHandler[]) => {
      const handler = middleware.at(-1);
      if (!handler) throw new Error(`Missing handler for ${method} ${path}`);
      handlers.set(`${method} ${path}`, handler);
    };
  register({ post: route("POST"), get: route("GET"), patch: route("PATCH") } as unknown as Express);
  return (method: string, path: string, input: Partial<Request> = {}) => {
    const handler = handlers.get(`${method} ${path}`);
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
    const res = {
      status(code: number) {
        status = code;
        return res;
      },
      json(body: unknown) {
        resolve({ status, body });
        return res;
      },
      set() {
        return res;
      },
      setHeader() {
        return res;
      },
    } as unknown as Response;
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
