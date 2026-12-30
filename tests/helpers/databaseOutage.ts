/** Make the database stop answering in the middle of a request, and list the app's own routes to try it on. */
import type express from "express";
import { vi } from "vitest";

import type { Method } from "./routeReplies";
import type { FactoryWorld } from "./rolledBackFactoryApp";

/**
 * Statements that log in, resolve the company and its permissions, or belong
 * to the request's transaction. They keep working, so the failure is met by
 * the route itself and not by the login checks in front of it.
 */
const ACCESS_CHECKS =
  /sp_migration_cutovers|accounting_posting_requests|\bsessions?\b|\busers\b|user_company_roles|\bcompanies\b|role_feature|feature_overrides|savepoint|^\s*(begin|commit|rollback|release|select 1)|set_config|security_permission|named_perm/i;

/**
 * The timed "system offline" check in front of every route reads this about
 * once a second and lets the request through when it cannot. Refusing it would
 * count against whichever route happens to be next.
 */
const isOfflineCheck = (text: string, values: unknown) =>
  text === "SELECT value FROM system_settings WHERE key = $1" &&
  Array.isArray(values) &&
  values[0] === "global_system_offline_until";

const OUTAGE = "The database is not answering";

/**
 * Refuse every data statement; `refused()` tells how many the current request met.
 *
 * A route can answer while its other statements are still on their way. Start
 * each request with `newRequest()`, which waits for those to finish, so they are
 * not counted against the next route.
 */
export function stopDatabase(w: Pick<FactoryWorld, "client">) {
  const answer = w.client.query.bind(w.client);
  let refused = 0;
  let running = 0;
  const spy = vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
    const [first, values] = args;
    const text = typeof first === "string" ? first : Reflect.get(Object(first), "text");
    if (typeof text === "string" && !isOfflineCheck(text, values) && !ACCESS_CHECKS.test(text)) {
      refused += 1;
      return Promise.reject(new Error(OUTAGE));
    }
    const reply: unknown = Reflect.apply(answer, w.client, args);
    if (reply instanceof Promise) {
      running += 1;
      const done = () => {
        running -= 1;
      };
      reply.then(done, done);
    }
    return reply;
  });
  return {
    newRequest: async () => {
      let seen: number;
      do {
        seen = refused;
        await new Promise((resolve) => setTimeout(resolve, 5));
      } while (running > 0 || refused !== seen);
      refused = 0;
    },
    refused: () => refused,
    restore: () => spy.mockRestore(),
  };
}

/** Every route registered on the app for the given methods, with 1 in place of each id. */
export function appRoutes(app: express.Express, methods: readonly Method[]) {
  return app.router.stack.flatMap(({ route }) => {
    if (!route) return [];
    const path = String(route.path);
    const layers = route.stack.map((layer) => layer.method);
    return methods
      .filter((method) => layers.includes(method))
      .map((method) => ({ method, path, url: path.replace(/:[A-Za-z]+(\([^)]*\))?/g, "1") }));
  });
}
