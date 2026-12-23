/**
 * Privileged-route refusal sweep: a View Only user is turned away by every
 * route that View Only may not use.
 *
 * The access boundary's decisions are unit-tested against the manifest in
 * tests/manifest-access-boundary.test.ts. This sweep checks the same promise
 * end to end through the real app: a View Only member of the world's company
 * calls every session-authenticated route whose declared roles exclude View
 * Only, plus the admin and maintenance routes whose role check lives in the
 * handler (their manifest rule reads "any"), and every call must be refused
 * with 403 (or one of the reviewed refusals below). Every ID names a real record of the company, so a policy that
 * looks the record up before the role check cannot answer 404 instead. Each request runs in its own savepoint, so a route that wrongly
 * accepted the call cannot change what later routes see.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { seedGenericCompanyRows } from "./helpers/genericCompanyRows";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const ROLE = "View Only";
const PLACEHOLDER_ID = 2_000_000_011;
const REQUEST_TIMEOUT_MS = 15_000;

/** Admin and maintenance routes that check the caller's role inside the handler. */
export const HANDLER_GUARDED_ADMIN_PATH = /^\/api\/(screen-feed\/admin|system|admin)\//;

interface RoleSet {
  allow?: string[];
  deny?: string[];
}
interface AccessRule {
  id: string;
  auth: string;
  roles: "any" | { session?: RoleSet; company?: RoleSet };
}

function refuses(set: RoleSet | undefined, role: string): boolean {
  if (!set) return false;
  return (set.allow !== undefined && !set.allow.includes(role)) || (set.deny ?? []).includes(role);
}

/** True when the rule's declared roles, or a handler-level admin check, exclude the role. */
export function excludesRole(rule: AccessRule, role: string): boolean {
  if (rule.roles === "any") return HANDLER_GUARDED_ADMIN_PATH.test(rule.id.split(" ")[1]);
  return refuses(rule.roles.session, role) || refuses(rule.roles.company, role);
}

/**
 * Refusals that reviewed code answers before the role check with a status
 * other than 403. Each is matched on its exact status and body.
 */
const REVIEWED_REFUSALS: { reason: string; matches: (route: SweptRoute, status: number, body: unknown) => boolean }[] =
  [
    {
      // server/middleware/productionBonusVoucherBoundary.ts refuses every
      // caller's change to a production bonus voucher, before authorization.
      reason: "production bonus voucher lock",
      matches: (_route, status, body) =>
        status === 409 && (body as { code?: string } | null)?.code === "PRODUCTION_BONUS_VOUCHER_LOCKED",
    },
    {
      // server/middleware/intercompanyConfigurationScope.ts answers 404 for a
      // company whose intercompany settings the caller may not manage.
      reason: "intercompany member list hides companies the caller cannot manage",
      matches: (route, status, body) =>
        route.routePath === "/api/companies/:id/member-ids" &&
        status === 404 &&
        (body as { message?: string } | null)?.message === "Company not found",
    },
  ];

interface SweptRoute {
  method: string;
  routePath: string;
}

function isRefusal(route: SweptRoute, status: number, body: unknown): boolean {
  return status === 403 || REVIEWED_REFUSALS.some((refusal) => refusal.matches(route, status, body));
}

interface RealIds {
  userId: string;
  companyId: number;
  roleId: number;
}

/**
 * Fills every parameter with a real record of the world's company, so a
 * policy that looks the record up first finds it and the role check decides:
 * user and company parameters get the Admin and the company, a role ID the
 * Admin's membership, and every other ID the generic row seeded with
 * PLACEHOLDER_ID.
 */
export function requestPath(routePath: string, ids: RealIds): string {
  const usersPath = /^\/api\/(admin\/)?users\//.test(routePath);
  return routePath.replace(/:(\w+)\??/g, (_, name: string) => {
    const key = name.toLowerCase();
    if (key === "userid" || (key === "id" && usersPath)) return ids.userId;
    if (key === "companyid" || (key === "id" && routePath.startsWith("/api/companies/"))) return String(ids.companyId);
    if (key === "id" && routePath.startsWith("/api/user-company-roles/")) return String(ids.roleId);
    return key.endsWith("id") ? String(PLACEHOLDER_ID) : "x";
  });
}

function sweptRoutes(): SweptRoute[] {
  const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), "config/route-access-manifest.json"), "utf8"));
  const seen = new Set<string>();
  const routes: SweptRoute[] = [];
  for (const rule of manifest.routes as AccessRule[]) {
    if (rule.auth !== "session" || !excludesRole(rule, ROLE)) continue;
    const [method, rest] = rule.id.split(" ");
    const routePath = rest.replace(/#\d+$/, "");
    const key = `${method} ${routePath}`;
    if (seen.has(key)) continue;
    seen.add(key);
    routes.push({ method, routePath });
  }
  return routes;
}

describe("privileged-route refusal sweep", () => {
  it("fills parameters with real records of the company", () => {
    const ids = { userId: "u-1", companyId: 7, roleId: 9 };
    expect(requestPath("/api/users/:id", ids)).toBe("/api/users/u-1");
    expect(requestPath("/api/admin/reset-password/:userId", ids)).toBe("/api/admin/reset-password/u-1");
    expect(requestPath("/api/user-locations/:userId/:companyId", ids)).toBe("/api/user-locations/u-1/7");
    expect(requestPath("/api/companies/:id/member-ids", ids)).toBe("/api/companies/7/member-ids");
    expect(requestPath("/api/user-company-roles/:id", ids)).toBe("/api/user-company-roles/9");
    expect(requestPath("/api/vouchers/:id/reverse", ids)).toBe(`/api/vouchers/${PLACEHOLDER_ID}/reverse`);
  });

  it("reads declared and handler-level role exclusions from a rule", () => {
    const rule = (id: string, roles: AccessRule["roles"]): AccessRule => ({ id, auth: "session", roles });
    expect(excludesRole(rule("GET /api/x#1", { session: { allow: ["Admin"] } }), ROLE)).toBe(true);
    expect(excludesRole(rule("GET /api/x#1", { company: { deny: [ROLE] } }), ROLE)).toBe(true);
    expect(excludesRole(rule("GET /api/x#1", { session: { deny: ["POS"] } }), ROLE)).toBe(false);
    expect(excludesRole(rule("GET /api/x#1", "any"), ROLE)).toBe(false);
    expect(excludesRole(rule("POST /api/screen-feed/admin/runtime/emergency-stop#1", "any"), ROLE)).toBe(true);
  });

  // One HTTP request per route, each through the full stack: about a minute
  // locally, about 6 minutes on a typical CI database shard, and just over 10
  // minutes on a slow runner (PR #4205). The budget covers the slow runner; the
  // assertions are unchanged.
  it("refuses a View Only user on every route View Only may not use", { timeout: 900_000 }, () =>
    withFactoryWorld(async (w) => {
      const viewer = await w.agentFor(ROLE);
      const tables = await seedGenericCompanyRows(w.client, w.companyId, { id: PLACEHOLDER_ID, marker: "ZZOWNROWZZ" });
      for (const table of ["vouchers", "ledger_accounts", "bank_accounts", "fixed_assets", "containers", "locations"]) {
        expect(tables, `no row in ${table}`).toContain(table);
      }
      const ids: RealIds = {
        userId: w.userId,
        companyId: w.companyId,
        roleId: await w.one(`SELECT id FROM user_company_roles WHERE user_id = $1 AND company_id = $2`, [
          w.userId,
          w.companyId,
        ]),
      };
      const routes = sweptRoutes();
      expect(routes.length).toBeGreaterThan(300);

      const accepted: string[] = [];
      for (const route of routes) {
        await w.q("SAVEPOINT sweep_request");
        const method = route.method.toLowerCase() as "get" | "post" | "put" | "patch" | "delete";
        const res = await viewer[method](requestPath(route.routePath, ids))
          .send(method === "get" ? undefined : {})
          .timeout(REQUEST_TIMEOUT_MS)
          .ok(() => true);
        await w.q("ROLLBACK TO SAVEPOINT sweep_request");
        if (!isRefusal(route, res.status, res.body)) accepted.push(`${res.status} ${route.method} ${route.routePath}`);
      }
      expect(accepted, "routes that did not refuse a View Only user with 403").toEqual([]);
    })
  );
});
