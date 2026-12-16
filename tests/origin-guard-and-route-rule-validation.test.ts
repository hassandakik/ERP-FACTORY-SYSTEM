/**
 * Two security gates exercised directly:
 *
 * - originGuard (server/security/originGuard.ts): a state-changing /api request
 *   whose Origin (or Referer fallback) host differs from the request host is
 *   refused with 403 CSRF_ORIGIN_MISMATCH and never reaches the handler; safe
 *   methods, non-API paths, exempt paths, header-less native clients, the same
 *   host and the Capacitor/Ionic WebView origins pass through.
 * - validateRouteAccessRule (server/security/access/validateRouteAccessRule.ts):
 *   each structural mistake in a route access rule is reported, and a valid
 *   rule reports nothing.
 */
import express, { type Request, type Response } from "express";
import type { RequestDouble } from "./helpers/routeCapture";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { isAllowedWebSocketOrigin, originGuard } from "../server/security/originGuard";
import { parseRuleId, validateRouteAccessRule } from "../server/security/access/validateRouteAccessRule";

function guardedApp() {
  const reached: string[] = [];
  const app = express();
  app.use(originGuard);
  app.all(/.*/, (req, res) => {
    reached.push(`${req.method} ${req.path}`);
    res.status(200).json({ ok: true });
  });
  return { app, reached };
}

describe("originGuard", () => {
  it("refuses a cross-site write before the handler runs", async () => {
    const { app, reached } = guardedApp();
    for (const headers of [
      { Origin: "https://evil.example" },
      { Referer: "https://evil.example/form" },
      { Origin: "http://localhost:9999" },
    ]) {
      const res = await request(app).post("/api/vouchers").set(headers).send({});
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("CSRF_ORIGIN_MISMATCH");
    }
    const del = await request(app).delete("/api/vouchers/1").set("Origin", "https://evil.example");
    expect(del.status).toBe(403);
    expect(reached).toEqual([]);
  });

  it("trusts a write from http://localhost only when NODE_ENV is development", async () => {
    const { app, reached } = guardedApp();
    const originalNodeEnv = process.env.NODE_ENV;
    try {
      for (const nodeEnv of ["production", "test"]) {
        process.env.NODE_ENV = nodeEnv;
        const res = await request(app).post("/api/vouchers").set("Origin", "http://localhost").send({});
        expect(res.status, nodeEnv).toBe(403);
        expect(res.body.code).toBe("CSRF_ORIGIN_MISMATCH");
      }
      expect(reached).toEqual([]);
      process.env.NODE_ENV = "development";
      const allowed = await request(app).post("/api/vouchers").set("Origin", "http://localhost").send({});
      expect(allowed.status).toBe(200);
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it("lets safe, non-API, exempt, native, same-host and WebView requests through", async () => {
    const { app, reached } = guardedApp();
    const evil = "https://evil.example";
    const cases: [string, string, Record<string, string>][] = [
      ["GET", "/api/vouchers", { Origin: evil }],
      ["HEAD", "/api/vouchers", { Origin: evil }],
      ["OPTIONS", "/api/vouchers", { Origin: evil }],
      ["POST", "/login", { Origin: evil }],
      ["POST", "/api/csp-report", { Origin: evil }],
      ["POST", "/api/vouchers", {}],
      ["POST", "/api/vouchers", { Origin: "not a url" }],
      ["POST", "/api/vouchers", { Origin: "capacitor://localhost" }],
      ["POST", "/api/vouchers", { Origin: "https://localhost" }],
      ["POST", "/api/vouchers", { Origin: "ionic://localhost" }],
    ];
    for (const [method, path, headers] of cases) {
      const res = await request(app)[method.toLowerCase() as "post"](path).set(headers);
      expect(res.status, `${method} ${path} ${JSON.stringify(headers)}`).toBe(200);
    }
    // Same host by Origin and, without Origin, by Referer.
    const sameHost = { Host: "erp.example.test" };
    const byOrigin = await request(app)
      .post("/api/vouchers")
      .set({ ...sameHost, Origin: "https://erp.example.test" });
    expect(byOrigin.status).toBe(200);
    const byReferer = await request(app)
      .put("/api/vouchers/1")
      .set({ ...sameHost, Referer: "https://erp.example.test/x" });
    expect(byReferer.status).toBe(200);
    expect(reached).toHaveLength(cases.length + 2);
  });
});

/** The part of Express's response the origin guard writes a refusal to. */
interface StatusResponse {
  status(code: number): { json(body: unknown): unknown };
}

describe("originGuard without a Host header", () => {
  it("leaves a request with no Host to downstream handling", () => {
    let passed = 0;
    let status: number | null = null;
    const req: RequestDouble = { method: "post", path: "/api/vouchers", headers: { origin: "https://evil.example" } };
    const res: StatusResponse = { status: (code) => ((status = code), { json: () => undefined }) };
    originGuard(req as Request, res as Response, () => {
      passed += 1;
    });
    expect([passed, status]).toEqual([1, null]);
  });
});

const valid = {
  id: "POST /api/things#1",
  guards: "requireAuth",
  auth: "session",
  companyScope: "active-company",
  roles: "any",
  permission: ["mod_erp"],
};

describe("isAllowedWebSocketOrigin", () => {
  it("admits clients without an Origin, the app WebViews and the request's own host only", () => {
    expect(isAllowedWebSocketOrigin(undefined, "erp.example")).toBe(true);
    expect(isAllowedWebSocketOrigin("capacitor://localhost", undefined)).toBe(true);
    expect(isAllowedWebSocketOrigin("https://erp.example", "erp.example")).toBe(true);
    expect(isAllowedWebSocketOrigin("https://erp.example", undefined)).toBe(false);
    expect(isAllowedWebSocketOrigin("https://evil.example", "erp.example")).toBe(false);
    expect(isAllowedWebSocketOrigin("not a url", "erp.example")).toBe(false);
  });
});

describe("validateRouteAccessRule", () => {
  it("accepts a well-formed rule and parses its id", () => {
    expect(validateRouteAccessRule(valid)).toEqual([]);
    expect(
      validateRouteAccessRule({
        ...valid,
        crossCompany: ["authorized-companies"],
        roles: { session: { allow: ["Admin"] }, company: { deny: ["POS"], reason: "operational-task" } },
        permission: ["mod_erp", { key: "mod_factory", bypassRoles: ["Developer"] }],
        policies: ["permissions-v2", "company-resource"],
      })
    ).toEqual([]);
    expect(parseRuleId("GET /api/x#2")).toEqual({ method: "GET", path: "/api/x", occurrence: 2 });
    expect(parseRuleId("bad")).toBeNull();
  });

  it("rejects non-objects and reports every structural field problem", () => {
    for (const rule of [null, "rule", [valid]])
      expect(validateRouteAccessRule(rule)).toEqual(["rule must be an object"]);
    expect(
      validateRouteAccessRule({ ...valid, id: 7, guards: "", extra: 1, auth: "cookie", companyScope: "x" })
    ).toEqual([
      '<missing id>: id must be "METHOD /path#n"',
      "<missing id>: guards is required",
      '<missing id>: unknown field "extra"',
      "<missing id>: auth must be one of session, public, service-token, signed-token, inherited",
      "<missing id>: companyScope must be one of active-company, pinned-company, request-resolved, context-optional, none",
    ]);
  });

  it("checks crossCompany scopes and that they are company-bound", () => {
    const at = valid.id;
    expect(validateRouteAccessRule({ ...valid, crossCompany: [] })).toEqual([
      `${at}: crossCompany must be a non-empty list`,
    ]);
    expect(validateRouteAccessRule({ ...valid, crossCompany: ["everyone"] })).toEqual([
      `${at}: unknown crossCompany scope "everyone"`,
    ]);
    expect(
      validateRouteAccessRule({
        ...valid,
        permission: "none",
        companyScope: "none",
        crossCompany: ["authorized-companies"],
      })
    ).toEqual([`${at}: crossCompany needs a company-bound companyScope`]);
  });

  it("checks role declarations and role rules", () => {
    const at = valid.id;
    const roles = (value: unknown) => validateRouteAccessRule({ ...valid, roles: value });
    expect(roles(null)).toEqual([`${at}: roles must be "any" or a role declaration`]);
    expect(roles([])).toEqual([`${at}: roles must be "any" or a role declaration`]);
    expect(roles({ other: 1 })).toEqual([`${at}: unknown roles field other`, `${at}: roles needs session or company`]);
    expect(roles({ session: "Admin" })).toEqual([`${at} roles.session: role rule must be an object`]);
    expect(roles({ session: { reason: "x", note: 1 } })).toEqual([
      `${at} roles.session: unknown role rule field note`,
      `${at} roles.session: role rule needs allow or deny`,
    ]);
    expect(roles({ session: { allow: [], deny: ["Boss"] } })).toEqual([
      `${at} roles.session: allow must be a non-empty list of roles`,
      `${at} roles.session: unknown role "Boss"`,
    ]);
    expect(roles({ company: { allow: ["Admin"], reason: "because" } })).toEqual([
      `${at}: roles.company.reason must be one of operational-task, global-export-center`,
    ]);
  });

  it("checks permission entries", () => {
    const at = valid.id;
    const permission = (value: unknown) => validateRouteAccessRule({ ...valid, permission: value });
    expect(permission([])).toEqual([`${at}: permission must be "none" or a non-empty list`]);
    expect(permission("mod_erp")).toEqual([`${at}: permission must be "none" or a non-empty list`]);
    expect(permission([3, null, { bypassRoles: ["Admin"] }])).toEqual([
      `${at}: permission entries must be a key or { key, bypassRoles }`,
      `${at}: permission entries must be a key or { key, bypassRoles }`,
      `${at}: permission entries must be a key or { key, bypassRoles }`,
    ]);
    expect(permission(["mod_nope", "mod_erp", "mod_erp"])).toEqual([
      `${at}: unknown permission key "mod_nope"`,
      `${at}: permission key "mod_erp" listed twice`,
    ]);
    expect(
      permission([
        { key: "mod_erp", bypassRoles: [], why: 1 },
        { key: "mod_pos", bypassRoles: ["Boss"] },
      ])
    ).toEqual([
      `${at}: unknown permission field why`,
      `${at}: bypassRoles must be a non-empty list of roles`,
      `${at}: unknown role "Boss"`,
    ]);
  });

  it("checks policy order and company-bound requirements", () => {
    const at = valid.id;
    const policies = (value: unknown) => validateRouteAccessRule({ ...valid, policies: value });
    expect(policies([])).toEqual([`${at}: policies must be a non-empty list`]);
    expect(policies(["mystery"])).toEqual([`${at}: unknown policy "mystery"`]);
    expect(policies(["company-resource", "permissions-v2"])).toEqual([
      `${at}: policies must be unique and in evaluation order`,
    ]);
    expect(policies(["company-resource", "company-resource"])).toEqual([
      `${at}: policies must be unique and in evaluation order`,
    ]);
    expect(
      validateRouteAccessRule({
        ...valid,
        companyScope: "context-optional",
        policies: ["company-resource"],
        roles: { company: { allow: ["Admin"], reason: "operational-task" } },
      })
    ).toEqual([
      `${at}: permission needs a company-bound companyScope`,
      `${at}: policies need a company-bound companyScope`,
      `${at}: roles.company needs a company-bound companyScope`,
    ]);
    expect(validateRouteAccessRule({ ...valid, auth: "service-token" })).toEqual([
      `${at}: a service-token route must not use a session company scope`,
    ]);
    expect(
      validateRouteAccessRule({ ...valid, auth: "service-token", companyScope: "none", permission: "none" })
    ).toEqual([]);
  });
});
