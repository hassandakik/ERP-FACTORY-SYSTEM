/**
 * Audit 3.9 access matrix: company user administration scope, privileged
 * roles and module/page permission semantics, for every company role. These
 * pin the decisions the inline role comparisons made before they became
 * named V2 role permissions; a converted module must give the same answer.
 */
import { describe, expect, it } from "vitest";

import {
  canAccessTargetUser,
  canAssignCompany,
  canAssignExistingTargetUser,
  canAssignRole,
  canMutateGlobalUserAccount,
  isDeveloperTarget,
  visibleUserIdsForCompany,
} from "../server/services/security/companyUserAdminScopePolicy";
import { isPrivilegedRole } from "../server/security/companyAccessBoundary";
import { canAccessModule, canAccessPage } from "../server/lib/permissionHelpers";
import { COMPANY_ROLE_NAMES } from "../shared/accessControlV2RolePermissions";

const ROLES = [...COMPANY_ROLE_NAMES, "developer", "", "Unknown"];
const rows = [
  { userId: "dev", companyId: 1, role: "Developer" },
  { userId: "dev", companyId: 2, role: "Admin" },
  { userId: "admin1", companyId: 1, role: "Admin" },
  { userId: "multi", companyId: 1, role: "Manager" },
  { userId: "multi", companyId: 2, role: "Manager" },
  { userId: "pos", companyId: 1, role: "POS" },
];

describe("company user administration scope", () => {
  it("hides Developer accounts from every company's user list", () => {
    expect([...visibleUserIdsForCompany(rows, 1)].sort()).toEqual(["admin1", "multi", "pos"]);
    expect(isDeveloperTarget(rows, "dev")).toBe(true);
    expect(isDeveloperTarget(rows, "admin1")).toBe(false);
  });

  it.each(ROLES)("actor %s: Developer targets and other companies only for Developer", (actor) => {
    const developer = actor === "Developer";
    expect(canAccessTargetUser(rows, "dev", 1, actor)).toBe(developer);
    expect(canAccessTargetUser(rows, "admin1", 1, actor)).toBe(true);
    expect(canAccessTargetUser(rows, "admin1", 2, actor)).toBe(false);
    expect(canMutateGlobalUserAccount(rows, "dev", 1, actor)).toBe(developer);
    expect(canMutateGlobalUserAccount(rows, "multi", 1, actor)).toBe(developer);
    expect(canMutateGlobalUserAccount(rows, "admin1", 1, actor)).toBe(true);
    expect(canMutateGlobalUserAccount(rows, "nobody", 1, actor)).toBe(developer);
    expect(canAssignExistingTargetUser(rows, "dev", actor)).toBe(developer);
    expect(canAssignExistingTargetUser(rows, "pos", actor)).toBe(true);
    expect(canAssignRole(actor, "Developer")).toBe(developer);
    expect(canAssignRole(actor, "Admin")).toBe(true);
    expect(canAssignCompany(actor, 2, 1)).toBe(developer);
    expect(canAssignCompany(actor, "1", 1)).toBe(true);
    expect(canAssignCompany(actor, "x", 1)).toBe(developer);
  });
});

describe("privileged roles", () => {
  it.each(ROLES)("%s", (role) => {
    expect(isPrivilegedRole(role)).toBe(["Admin", "Owner", "Developer"].includes(role));
  });
  it("is false for missing roles", () => {
    expect(isPrivilegedRole(null)).toBe(false);
    expect(isPrivilegedRole(undefined)).toBe(false);
  });
});

describe("module and page permissions per role", () => {
  const none = new Map<string, boolean>();
  const granted = new Map([
    ["mod_erp", true],
    ["settings", true],
  ]);
  const revoked = new Map([
    ["mod_erp", false],
    ["settings", false],
  ]);

  it.each(ROLES)("%s", (role) => {
    const always = role === "Admin" || role === "Developer";
    const normal = role === "Normal User";
    const tester = role === "ERP Tester";
    if (role === "Create Only") return; // delegated to createOnlyRolePolicy, covered by its own suite
    expect(canAccessModule(role, "mod_erp", none)).toBe(always || !normal);
    expect(canAccessModule(role, "mod_erp", granted)).toBe(true);
    expect(canAccessModule(role, "mod_erp", revoked)).toBe(always);
    expect(canAccessPage(role, "settings", granted)).toBe(!tester);
    expect(canAccessPage(role, "settings", none)).toBe(always || (!normal && !tester));
  });
});
