import { describe, it, expect } from "vitest";
import { pilotActorEnabled, pilotMembershipAllowed } from "../server/services/reportBuilder/pilotPolicy";
import { accountCursor, readAccountCursor } from "../server/services/reportBuilder/reportApiCursor";
import { RouteAccessResolver } from "../server/security/access/routeAccessManifest";
import manifest from "../config/route-access-manifest.json";
import type { RouteAccessManifest } from "../server/security/access/routeAccessManifest";
const membership = {
  role: "Developer",
  assignedLocationId: null,
  cashAccountId: null,
  posStation: null,
  posViewOnly: false,
};
const allowed = {
  active: true,
  companyActive: true,
  hiddenFields: [],
  memberships: [membership],
  hasLocationRestrictions: false,
};
describe("Report Builder pilot boundary", () => {
  it("defaults disabled and requires exact explicit actor opt-in", () => {
    expect(pilotActorEnabled("pilot", {})).toBe(false);
    expect(pilotActorEnabled("pilot", { REPORT_BUILDER_ENABLED: "true" })).toBe(false);
    expect(
      pilotActorEnabled("pilot", { REPORT_BUILDER_ENABLED: "true", REPORT_BUILDER_PILOT_USER_IDS: "other,pilot" })
    ).toBe(true);
    expect(pilotActorEnabled("pil", { REPORT_BUILDER_ENABLED: "true", REPORT_BUILDER_PILOT_USER_IDS: "pilot" })).toBe(
      false
    );
  });
  it("admits only unrestricted Developer or Admin memberships", () => {
    expect(pilotMembershipAllowed(allowed)).toBe(true);
    expect(pilotMembershipAllowed({ ...allowed, memberships: [{ ...membership, role: "Admin" }] })).toBe(true);
    expect(
      pilotMembershipAllowed({ ...allowed, memberships: [{ ...membership, role: "Admin", assignedLocationId: 1 }] })
    ).toBe(false);
    expect(
      pilotMembershipAllowed({ ...allowed, memberships: [{ ...membership, role: "Admin" }], hiddenFields: ["cost"] })
    ).toBe(false);
    for (const role of ["Manager", "Normal User", "View Only", "Create Only", "POS", "ERP Tester"])
      expect(pilotMembershipAllowed({ ...allowed, memberships: [{ ...membership, role }] }), role).toBe(false);
    expect(pilotMembershipAllowed({ ...allowed, memberships: [] })).toBe(false);
    expect(pilotMembershipAllowed({ ...allowed, memberships: [membership, membership] })).toBe(false);
    expect(pilotMembershipAllowed({ ...allowed, memberships: [{ ...membership, role: "Owner" }] })).toBe(false);
  });
  it("rejects inactive users/companies and location/field restrictions", () => {
    expect(pilotMembershipAllowed({ ...allowed, active: false })).toBe(false);
    expect(pilotMembershipAllowed({ ...allowed, companyActive: false })).toBe(false);
    expect(pilotMembershipAllowed({ ...allowed, hiddenFields: ["cost"] })).toBe(false);
    expect(pilotMembershipAllowed({ ...allowed, hasLocationRestrictions: true })).toBe(false);
    expect(pilotMembershipAllowed({ ...allowed, memberships: [{ ...membership, assignedLocationId: 1 }] })).toBe(false);
  });
  it("binds an opaque account cursor to actor, owner and search scope", () => {
    const secret = "synthetic-cursor-key",
      scope = { actor: "a", owner: 1, companyId: 2, query: "cash" };
    const token = accountCursor(secret, scope, 42);
    expect(readAccountCursor(secret, scope, token)).toBe(42);
    expect(() => readAccountCursor(secret, { ...scope, actor: "b" }, token)).toThrow();
    expect(() => readAccountCursor(secret, { ...scope, companyId: 3 }, token)).toThrow();
    expect(() => readAccountCursor(secret, scope, token + "x")).toThrow();
    expect(() => readAccountCursor("wrong", scope, token)).toThrow();
  });
  it("declares every pilot endpoint with active owner and authorized company scope", () => {
    const resolver = new RouteAccessResolver(manifest as unknown as RouteAccessManifest);
    const routes = manifest.routes.filter((r) => r.id.startsWith("POST /api/report-builder/"));
    expect(routes).toHaveLength(37);
    for (const route of routes) {
      const path = route.id.split(" ")[1].split("#")[0],
        rule = resolver.resolve("POST", path);
      expect(rule?.companyScope).toBe("active-company");
      expect(rule?.crossCompany.has("authorized-companies")).toBe(true);
      expect(
        rule?.companyRoles.some(
          (r) => r.allow?.length === 2 && r.allow.includes("Developer") && r.allow.includes("Admin")
        )
      ).toBe(true);
      expect(route.guards.includes("validateRequest")).toBe(true);
    }
  });
});
