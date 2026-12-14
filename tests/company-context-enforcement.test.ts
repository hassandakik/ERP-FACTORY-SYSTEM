import { describe, expect, it } from "vitest";
import {
  decideExplicitCompanyContext,
  decideRouteCompanyContext,
} from "../server/services/security/companyContextEnforcementAdapter";
import type { SessionData } from "express-session";
import { stubAs } from "./helpers/typed-stub-g1";

/** The adapter reads only the company fields of the session; the cookie is irrelevant here. */
function session(fields: Partial<SessionData>): SessionData {
  return stubAs<SessionData>(fields);
}

describe("explicit company context enforcement", () => {
  it("accepts the authenticated company with no assertions", () => {
    expect(decideExplicitCompanyContext(session({ currentCompanyId: 7 }))).toEqual({
      allowed: true,
      companyId: 7,
      code: "COMPANY_CONTEXT_OK",
    });
  });

  it("rejects a missing authenticated company", () => {
    expect(decideExplicitCompanyContext(session({}))).toEqual({
      allowed: false,
      companyId: null,
      code: "COMPANY_CONTEXT_REQUIRED",
    });
  });

  it("accepts matching request and legacy factory assertions", () => {
    expect(decideExplicitCompanyContext(session({ currentCompanyId: 7, factoryCompanyId: 7 }), [7, 7])).toEqual({
      allowed: true,
      companyId: 7,
      code: "COMPANY_CONTEXT_OK",
    });
  });

  it("rejects a mismatched request-supplied company assertion", () => {
    expect(decideExplicitCompanyContext(session({ currentCompanyId: 7 }), [8])).toEqual({
      allowed: false,
      companyId: 7,
      code: "COMPANY_CONTEXT_MISMATCH",
    });
  });

  it("rejects a mismatched legacy factory session company", () => {
    expect(decideExplicitCompanyContext(session({ currentCompanyId: 7, factoryCompanyId: 8 }))).toEqual({
      allowed: false,
      companyId: 7,
      code: "COMPANY_CONTEXT_MISMATCH",
    });
  });

  it("does not permit legacy factoryCompanyId to replace a missing current company", () => {
    expect(decideExplicitCompanyContext(session({ factoryCompanyId: 7 }))).toEqual({
      allowed: false,
      companyId: null,
      code: "COMPANY_CONTEXT_REQUIRED",
    });
  });
});

describe("route-aware company context enforcement", () => {
  it("uses the pinned company for Factory raw-stock routes", () => {
    expect(
      decideRouteCompanyContext(session({ currentCompanyId: 7, factoryCompanyId: 8 }), "/api/factory/raw-stock")
    ).toEqual({
      allowed: true,
      companyId: 8,
      code: "COMPANY_CONTEXT_OK",
    });
  });

  it("keeps ERP administration routes on currentCompanyId across tabs", () => {
    expect(
      decideRouteCompanyContext(session({ currentCompanyId: 7, factoryCompanyId: 8 }), "/api/admin/users")
    ).toEqual({
      allowed: true,
      companyId: 7,
      code: "COMPANY_CONTEXT_OK",
    });
  });

  it("rejects a request assertion that targets the wrong route company", () => {
    expect(
      decideRouteCompanyContext(session({ currentCompanyId: 7, factoryCompanyId: 8 }), "/api/factory/raw-stock", [7])
    ).toEqual({
      allowed: false,
      companyId: 8,
      code: "COMPANY_CONTEXT_MISMATCH",
    });
  });
});
