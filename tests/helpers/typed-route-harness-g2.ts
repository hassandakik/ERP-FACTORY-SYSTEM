import express, { type Express, type Response } from "express";

const VERBS = new Set(["get", "head", "post", "put", "patch", "delete"]);

/**
 * A real Express app whose verb methods (`get`, `head`, `post`, `put`, `patch`,
 * `delete`) record the handler chain they are given instead of routing it.
 * Everything else falls through to the real app, so the result can be handed
 * to any `register*Routes(app: Express)` function without a cast.
 *
 * `H` is the handler shape the test calls the recorded handlers with.
 */
export function recordingExpressApp<H>(record: (method: string, path: string, handlers: H[]) => void): Express {
  return new Proxy(express(), {
    get(target, prop, receiver) {
      if (typeof prop === "string" && VERBS.has(prop)) {
        return (path: unknown, ...handlers: H[]) => {
          if (typeof path === "string") record(prop.toUpperCase(), path, handlers);
          return receiver;
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

/**
 * Presents a plain collector object as an Express `Response`, for code under
 * test that takes a `Response` but only touches the members the collector
 * implements. Every read, write and `in` check goes to `members` exactly as it
 * would on the plain object; Express's response prototype only supplies the
 * static type, it is never consulted.
 */
export function responseStandIn(members: Record<string, unknown>): Response {
  return new Proxy(express.response, {
    get: (_target, prop) => Reflect.get(members, prop, members),
    set: (_target, prop, value) => Reflect.set(members, prop, value),
    has: (_target, prop) => Reflect.has(members, prop),
    getPrototypeOf: () => Reflect.getPrototypeOf(members),
  });
}
