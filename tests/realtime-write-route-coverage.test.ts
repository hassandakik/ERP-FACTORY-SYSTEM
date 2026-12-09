import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { classifyRealtimeWrite, shouldEmitWriteInvalidation } from "../shared/realtimeInvalidation";
import { findRealtimeWriteRule, REALTIME_WRITE_RULES } from "../shared/realtimeWriteTopicRules";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

type WriteRoute = { method: string; template: string; url: string };

function readConfig<T>(file: string): T {
  return JSON.parse(readFileSync(path.resolve(__dirname, "../config", file), "utf8")) as T;
}

/** The route manifest plus the reviewed additions not yet folded into it. */
function registeredWriteRoutes(): WriteRoute[] {
  const manifest = readConfig<{ routes: string[] }>("route-manifest.json");
  const ratchets = readConfig<{ ratchets: Record<string, { routeManifestAdditions?: string[] }> }>("ratchets.json");
  const additions = Object.values(ratchets.ratchets).flatMap((ratchet) => ratchet.routeManifestAdditions ?? []);
  return [...manifest.routes, ...additions]
    .map((entry) => entry.split(" "))
    .filter(([method, template]) => WRITE_METHODS.has(method) && template.startsWith("/api/"))
    .map(([method, template]) => ({ method, template, url: template.replace(/:[A-Za-z_]+/g, "1") }));
}

type Outcome = "silent" | "topical" | "blanket-by-rule" | "unclassified";

function outcome(route: WriteRoute): Outcome {
  if (!shouldEmitWriteInvalidation(route.method, route.url)) return "silent";
  if (classifyRealtimeWrite(route.url, {}).topics?.length) return "topical";
  const rule = findRealtimeWriteRule(route.url);
  return rule && "blanket" in rule ? "blanket-by-rule" : "unclassified";
}

describe("realtime write route coverage", () => {
  const routes = registeredWriteRoutes();

  it("reads the registered write routes", () => {
    expect(routes.length).toBeGreaterThan(1000);
  });

  it("gives every registered write a topic, a silent rule or a reasoned blanket rule", () => {
    const unclassified = routes.filter((route) => outcome(route) === "unclassified");
    expect(unclassified.map((route) => `${route.method} ${route.template}`)).toEqual([]);
  });

  it("keeps the blanket fallback rare and reasoned", () => {
    const blanket = routes.filter((route) => outcome(route) === "blanket-by-rule");
    expect(blanket.length).toBeLessThan(80);
    for (const rule of REALTIME_WRITE_RULES) {
      if ("blanket" in rule) expect(rule.blanket.length).toBeGreaterThan(20);
      if ("silent" in rule) expect(rule.silent.length).toBeGreaterThan(20);
    }
  });

  it("has no dead rules: each rule decides at least one registered write route", () => {
    const used = new Set(routes.map((route) => findRealtimeWriteRule(route.url)).filter(Boolean));
    const dead = REALTIME_WRITE_RULES.filter((rule) => !used.has(rule)).map((rule) => String(rule.match));
    expect(dead).toEqual([]);
  });

  it("classifies families that used to fall back to a refetch-everything broadcast", () => {
    expect(classifyRealtimeWrite("/api/retail/products/4", {}).topics).toContain("retail");
    expect(classifyRealtimeWrite("/api/properties/rental/payments", {}).topics).toEqual(["properties", "accounting"]);
    expect(classifyRealtimeWrite("/api/payroll/runs/3", {}).topics).toEqual(["payroll", "accounting"]);
    expect(classifyRealtimeWrite("/api/purchase-orders/3", {}).topics).toContain("containers");
    expect(classifyRealtimeWrite("/api/permissions-v2/role-rules", {}).topics).toEqual(["admin", "reference"]);
    expect(classifyRealtimeWrite("/api/files/upload", {}).topics).toEqual(["documents"]);
  });

  it("does not broadcast credential, preview and remote-support writes", () => {
    expect(shouldEmitWriteInvalidation("POST", "/api/auth/login")).toBe(false);
    expect(shouldEmitWriteInvalidation("POST", "/api/auth/passkey/register/verify")).toBe(false);
    expect(shouldEmitWriteInvalidation("POST", "/api/po-import/parse")).toBe(false);
    expect(shouldEmitWriteInvalidation("POST", "/api/report-builder/templates/list")).toBe(false);
    expect(shouldEmitWriteInvalidation("POST", "/api/screen-feed/control/sessions")).toBe(false);
    // Writes in the same families still broadcast.
    expect(shouldEmitWriteInvalidation("POST", "/api/auth/set-company")).toBe(true);
    expect(shouldEmitWriteInvalidation("POST", "/api/po-import/import")).toBe(true);
    expect(shouldEmitWriteInvalidation("POST", "/api/report-builder/templates/save")).toBe(true);
  });

  it("keeps cross-module maintenance writes on the blanket fallback", () => {
    expect(classifyRealtimeWrite("/api/admin/rebuild-inventory", {})).toEqual({});
    expect(classifyRealtimeWrite("/api/approvals/5/execute", {})).toEqual({});
    expect(classifyRealtimeWrite("/api/approvals/5/approve", {}).topics).toEqual(["admin", "reference"]);
  });
});
