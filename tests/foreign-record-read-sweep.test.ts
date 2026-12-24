/**
 * Foreign-record read sweep: no read route returns another company's record
 * when it is asked for that record's ID.
 *
 * Inside one rolled-back transaction, a second ("foreign") company gets one
 * row in every company-owned table that can be filled generically, every row
 * with the same ID and with a marker text in its required and descriptive
 * text columns. The world's Admin, who holds every named permission but
 * belongs only to its own company, then calls every session-authenticated GET
 * route that takes an ID parameter with that ID in each ID position. No
 * response may contain the marker.
 *
 * The sweep needs no mapping from routes to tables: whichever table a route
 * reads, the foreign row with that ID is there. A route that looks records up
 * by ID without scoping the lookup to the active company returns the marker
 * and fails the sweep, naming the route. Hand-written cases for specific
 * routes stay in tests/direct-id-company-isolation.test.ts.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { seedGenericCompanyRows } from "./helpers/genericCompanyRows";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const FOREIGN_ID = 2_000_000_011;
const MARKER = "ZZFOREIGNLEAKZZ";
const REQUEST_TIMEOUT_MS = 15_000;

/** Same exclusions as the deep read sweep: side effects, files, external services and live feeds. */
const EXCLUDED_PATTERNS: RegExp[] = [
  /(^|\/)(debug)(\/|$)/i,
  /(repair|recalc|migration|migrate|cutover|backup|restore|reset|seed|rebuild|purge)/i,
  /(^|\/)(run|apply|execute|trigger|sync)(\/|$)/i,
  /(export|download|template|print|pdf|xlsx|csv|zip|image|photo|file|attachment|document)/i,
  /(whatsapp|email|openai|gemini|ai-validation|track|trace|webhook|stream|events|live)/i,
];

/** A request path for a route, or null when a parameter cannot be filled with the foreign ID or a fixed value. */
export function foreignRequestPath(routePath: string): string | null {
  let unfillable = false;
  const filled = routePath.replace(/:(\w+)\??/g, (_, name: string) => {
    const key = name.toLowerCase();
    if (key === "id" || (key.endsWith("id") && !["userid", "sessionid"].includes(key))) return String(FOREIGN_ID);
    if (key === "year") return "2026";
    if (key === "month") return "12";
    if (key === "date") return "2026-12-23";
    unfillable = true;
    return "";
  });
  return unfillable ? null : filled;
}

function sweptRoutes(): { routePath: string; requestPath: string }[] {
  const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), "config/route-access-manifest.json"), "utf8"));
  const seen = new Set<string>();
  const routes: { routePath: string; requestPath: string }[] = [];
  for (const route of manifest.routes as { id: string; auth: string }[]) {
    const [method, rest] = route.id.split(" ");
    const routePath = rest.replace(/#\d+$/, "");
    if (method !== "GET" || route.auth !== "session" || !routePath.includes(":")) continue;
    if (EXCLUDED_PATTERNS.some((pattern) => pattern.test(routePath)) || seen.has(routePath)) continue;
    const requestPath = foreignRequestPath(routePath);
    if (!requestPath) continue;
    seen.add(routePath);
    routes.push({ routePath, requestPath });
  }
  return routes;
}

/** Creates the foreign company and its rows; returns the tables that hold a foreign row. */
async function seedForeignCompany(w: FactoryWorld): Promise<{ companyId: number; tables: Set<string> }> {
  const companyId = await w.one(
    `INSERT INTO companies (code, name, company_type, base_currency)
     VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
    [`${MARKER}${w.tag}`.slice(0, 40)]
  );
  return { companyId, tables: await seedGenericCompanyRows(w.client, companyId, { id: FOREIGN_ID, marker: MARKER }) };
}

describe("foreign-record read sweep", () => {
  it("builds request paths only for parameters it can fill", () => {
    expect(foreignRequestPath("/api/suppliers/:id")).toBe(`/api/suppliers/${FOREIGN_ID}`);
    expect(foreignRequestPath("/api/x/:containerId/lines/:lineId")).toBe(`/api/x/${FOREIGN_ID}/lines/${FOREIGN_ID}`);
    expect(foreignRequestPath("/api/payroll/:year/:month")).toBe("/api/payroll/2026/12");
    expect(foreignRequestPath("/api/stock/barcode/:barcode")).toBeNull();
    expect(foreignRequestPath("/api/users/:userId")).toBeNull();
  });

  // One HTTP request per route, each through the full stack: under a minute on
  // a fresh database, but about 6 minutes (just over 10 on a slow runner, PR
  // #4205) late in a CI shard whose database earlier files have filled. PR
  // checks therefore run this file in its own "access sweeps" backend job on a
  // fresh database; the budget still covers the slow case for other runs.
  it("never returns another company's record for its ID", { timeout: 900_000 }, () =>
    withFactoryWorld(async (w) => {
      const foreign = await seedForeignCompany(w);
      // Enough of the schema must hold a foreign row for the sweep to mean anything.
      for (const table of ["suppliers", "customers", "stock_items", "locations", "ledger_accounts", "containers"]) {
        expect(foreign.tables, `no foreign row in ${table}`).toContain(table);
      }
      expect(foreign.tables.size).toBeGreaterThan(200);

      // Positive control: the same lookup for a record of the Admin's own
      // company returns its marker, so a missing marker means scoping worked.
      const ownSupplier = await w.one(
        `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, $3, 'own@example.test') RETURNING id`,
        [w.companyId, `${w.tag}S`, `${MARKER} own`]
      );
      const own = await w.agent.get(`/api/suppliers/${ownSupplier}`);
      expect(own.status).toBe(200);
      expect(own.text).toContain(MARKER);

      const routes = sweptRoutes();
      expect(routes.length).toBeGreaterThan(250);
      const leaks: string[] = [];
      const statuses = new Map<number, number>();
      for (const route of routes) {
        // Each request runs in its own savepoint, so a route that fails a
        // query (or writes) cannot abort or change what later routes see.
        await w.q("SAVEPOINT sweep_request");
        const res = await w.agent
          .get(route.requestPath)
          .timeout(REQUEST_TIMEOUT_MS)
          .ok(() => true);
        await w.q("ROLLBACK TO SAVEPOINT sweep_request");
        statuses.set(res.status, (statuses.get(res.status) ?? 0) + 1);
        if ((res.text ?? "").includes(MARKER)) leaks.push(`${res.status} GET ${route.routePath}`);
      }
      expect(leaks, "routes that returned the foreign company's record").toEqual([]);
      // The sweep reached the handlers rather than being turned away wholesale.
      expect(statuses.get(401) ?? 0).toBe(0);
      expect((statuses.get(200) ?? 0) + (statuses.get(404) ?? 0)).toBeGreaterThan(routes.length / 2);
    })
  );
});
