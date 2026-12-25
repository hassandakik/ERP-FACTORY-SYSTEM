/** One route registrar on its own Express app, signed in as the world's user, and a database that fails on demand. */
import express, { type Express } from "express";
import request from "supertest";
import { vi } from "vitest";

import type { FactoryWorld } from "./rolledBackFactoryApp";

/**
 * Several registrars answer the same path in the full app and the first one
 * decides. Registered alone, each must hold the rule by itself. A request no
 * handler of the registrar takes answers 599, "left to the next route".
 */
export function routeAlone(w: FactoryWorld, register: (app: Express) => void, session: Record<string, unknown> = {}) {
  const app = express();
  app.use(express.json());
  const signedIn = {
    userId: w.userId,
    username: w.username,
    currentRole: "Admin",
    currentCompanyId: w.companyId,
    factoryCompanyId: w.companyId,
    ...session,
  };
  app.use((req, _res, next) => {
    Object.assign(req, { session: signedIn });
    next();
  });
  register(app);
  app.use((_req, res) => {
    res.status(599).json({ message: "left to the next route" });
  });
  return request(app);
}

/** While `work` runs, every statement matching `statement` fails; the rest reach the database. */
export async function whileFailing<T>(
  w: Pick<FactoryWorld, "client">,
  statement: RegExp,
  work: () => PromiseLike<T>,
  message = "connection lost"
): Promise<T> {
  const send = w.client.query.bind(w.client);
  const spy = vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
    const [first] = args;
    const text = typeof first === "string" ? first : Reflect.get(Object(first), "text");
    return statement.test(String(text)) ? Promise.reject(new Error(message)) : Reflect.apply(send, w.client, args);
  });
  try {
    return await work();
  } finally {
    spy.mockRestore();
  }
}

/** Another user's `change` lands just before the first statement matching `statement` runs. */
export async function whileChanging<T>(
  w: Pick<FactoryWorld, "client">,
  statement: RegExp,
  change: [text: string, values: unknown[]],
  work: () => PromiseLike<T>
): Promise<T> {
  const send = w.client.query.bind(w.client);
  let done = false;
  const spy = vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
    const [first] = args;
    const text = typeof first === "string" ? first : Reflect.get(Object(first), "text");
    if (done || !statement.test(String(text))) return Reflect.apply(send, w.client, args);
    done = true;
    return send(...change).then(() => Reflect.apply(send, w.client, args));
  });
  try {
    return await work();
  } finally {
    spy.mockRestore();
  }
}
