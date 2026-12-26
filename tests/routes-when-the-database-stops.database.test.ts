/**
 * When the database stops answering, no page may show an empty or partial
 * result as if it were real and no write may say it was saved. This walks
 * every route the app registers, so a new route is held to it as well.
 */
import { describe, expect, it } from "vitest";

import { appRoutes, stopDatabase } from "./helpers/databaseOutage";
import { rolledBackApp, withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { call, type Method } from "./helpers/routeReplies";

/** Streams, logins, sending of reports, whole-database work and one-off cutover tools are not walked. */
const NOT_WALKED =
  /trigger-|send-|backup|restore|shutdown|wipe|reset|deploy|\/auth\/|logout|session|stream|events|\*|cutover|jnah|rehears/i;

/** Answers built from the login's own company and user records. */
const ANSWERS_WITHOUT_IT = new Set([
  "get /api/users",
  "get /api/global-ledger/companies",
  "get /api/container-tracking/status",
  // Sent while a page closes: nobody reads the answer.
  "delete /api/user-presence",
  "post /api/user-presence/leave",
]);

/**
 * Known gaps, reported rather than accepted: these answer 200 with zeros. Take
 * a route off this list when it answers with an error instead.
 */
const SHOWS_ZEROS = new Set([
  "get /api/factory/bilingual-snapshots/diagnose",
  "post /api/factory/bilingual-snapshots/backfill",
  "get /api/stats/country-activity",
  "get /api/notifications/unread-count",
]);

async function walk(companyType: "factory" | "erp", methods: readonly Method[]) {
  const claimed: string[] = [];
  let failed = 0;
  await withFactoryWorld(
    async (w) => {
      const routes = appRoutes(await rolledBackApp(), methods).filter(
        ({ path }) => path.startsWith("/api") && !NOT_WALKED.test(path)
      );
      const database = stopDatabase(w);
      try {
        for (const { method, path, url } of routes) {
          await database.newRequest();
          const res = await call(w, method, url, method === "get" ? null : {});
          if (database.refused() === 0) continue;
          const name = `${method} ${path}`;
          if (res.status >= 400) failed += 1;
          else if (!ANSWERS_WITHOUT_IT.has(name) && !SHOWS_ZEROS.has(name)) claimed.push(`${name}: ${res.status}`);
        }
      } finally {
        database.restore();
      }
    },
    { companyType }
  );
  return { claimed, failed };
}

describe("every route while the database does not answer", () => {
  // Far more routes meet the outage than this today; the floor only shows that the walk took place.
  it.each([
    ["factory", "reads", ["get"], 500],
    ["factory", "writes", ["post", "put", "patch", "delete"], 400],
    ["erp", "reads", ["get"], 300],
    ["erp", "writes", ["post", "put", "patch", "delete"], 250],
  ] as const)(
    "fails openly for a %s company's %s",
    async (companyType, _kind, methods, atLeast) => {
      const { claimed, failed } = await walk(companyType, methods);
      expect(claimed).toEqual([]);
      expect(failed).toBeGreaterThan(atLeast);
    },
    240_000
  );
});
