/**
 * Boundary cases of the canonical authorization decision: actor company
 * context, the action name, the same-company switch, and the role-only and
 * permission-only policy shapes.
 */
import { describe, expect, it } from "vitest";
import {
  AuthorizationDeniedError,
  assertAuthorized,
  decideAuthorization,
  type AuthorizationRequest,
} from "../server/services/security/authorizationPolicy";

const allow = { effect: "allow", code: "AUTHORIZED" };
const deny = (code: string) => ({ effect: "deny", code });

function request(overrides: Partial<AuthorizationRequest> = {}): AuthorizationRequest {
  return {
    actor: { userId: 1, role: "Manager", companyId: 10, permissions: ["inventory.write"] },
    domain: "inventory",
    action: "stock.adjust",
    resource: { companyId: 10 },
    allowedRoles: ["Manager"],
    requiredPermissions: ["inventory.write"],
    ...overrides,
  };
}

describe("decideAuthorization actor and action", () => {
  it("requires a positive integer actor company", () => {
    for (const companyId of [0, -1, 1.5]) {
      expect(decideAuthorization(request({ actor: { userId: 1, role: "Admin", companyId } }))).toEqual(
        deny("COMPANY_CONTEXT_INVALID")
      );
    }
    expect(
      decideAuthorization(
        request({
          actor: { userId: 1, role: "Manager", companyId: 1, permissions: ["inventory.write"] },
          resource: { companyId: 1 },
        })
      )
    ).toEqual(allow);
  });

  it("refuses a blank or non-text action", () => {
    const actions: unknown[] = ["", "   ", 7, undefined];
    for (const action of actions) {
      expect(decideAuthorization(request({ action: action as string }))).toEqual(deny("POLICY_NOT_DEFINED"));
    }
    expect(decideAuthorization(request({ action: "x" }))).toEqual(allow);
  });
});

describe("decideAuthorization company isolation", () => {
  it("allows a resource with no company, or with no resource at all", () => {
    expect(decideAuthorization(request({ resource: { companyId: null } }))).toEqual(allow);
    expect(decideAuthorization(request({ resource: undefined }))).toEqual(allow);
  });

  it("enforces isolation by default and when explicitly requested", () => {
    expect(decideAuthorization(request({ resource: { companyId: 11 } }))).toEqual(deny("CROSS_COMPANY_ACCESS_DENIED"));
    expect(decideAuthorization(request({ resource: { companyId: 11 }, requireSameCompany: true }))).toEqual(
      deny("CROSS_COMPANY_ACCESS_DENIED")
    );
    expect(decideAuthorization(request({ resource: { companyId: 0 } }))).toEqual(deny("CROSS_COMPANY_ACCESS_DENIED"));
  });

  it("lets a caller opt out of the same-company check", () => {
    expect(decideAuthorization(request({ resource: { companyId: 11 }, requireSameCompany: false }))).toEqual(allow);
    expect(decideAuthorization(request({ resource: { companyId: 0 }, requireSameCompany: false }))).toEqual(allow);
  });
});

describe("decideAuthorization policy shapes", () => {
  it("defaults to deny when neither roles nor permissions are given", () => {
    expect(decideAuthorization(request({ allowedRoles: undefined, requiredPermissions: undefined }))).toEqual(
      deny("POLICY_NOT_DEFINED")
    );
  });

  it("evaluates a permission-only policy for any role", () => {
    const permissionOnly = { allowedRoles: undefined, requiredPermissions: ["inventory.write"] };
    expect(
      decideAuthorization(
        request({
          ...permissionOnly,
          actor: { userId: 1, role: "Clerk", companyId: 10, permissions: ["inventory.write"] },
        })
      )
    ).toEqual(allow);
    expect(decideAuthorization(request({ ...permissionOnly, allowedRoles: [] }))).toEqual(allow);
    expect(
      decideAuthorization(request({ ...permissionOnly, actor: { userId: 1, role: "Clerk", companyId: 10 } }))
    ).toEqual(deny("PERMISSION_REQUIRED"));
  });

  it("evaluates a role-only policy without asking for permissions", () => {
    const roleOnly = { requiredPermissions: undefined, allowedRoles: ["Manager"] };
    expect(decideAuthorization(request({ ...roleOnly, actor: { userId: 1, role: "Manager", companyId: 10 } }))).toEqual(
      allow
    );
    expect(decideAuthorization(request({ ...roleOnly, actor: { userId: 1, role: "Clerk", companyId: 10 } }))).toEqual(
      deny("ROLE_NOT_ALLOWED")
    );
  });
});

describe("assertAuthorized", () => {
  it("returns quietly when the request is allowed", () => {
    expect(() => assertAuthorized(request())).not.toThrow();
  });

  it("throws a named, non-leaking error carrying the decision code", () => {
    const error = new AuthorizationDeniedError({ effect: "deny", code: "ROLE_NOT_ALLOWED" });
    expect(error.name).toBe("AuthorizationDeniedError");
    expect(error.message).toBe("Forbidden");
    expect(() => assertAuthorized(request({ actor: null }))).toThrowError(
      expect.objectContaining({ name: "AuthorizationDeniedError", code: "AUTHENTICATION_REQUIRED" })
    );
  });
});
