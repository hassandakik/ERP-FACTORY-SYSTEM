import { describe, expect, it } from "vitest";
import { CompanyIsolationError } from "./companyIsolationPolicy";
import { isCompanyIsolationError, resolveRequestCompanyId, resolveSessionCompanyActor } from "./requestCompanyScope";

const session = {
  userId: 7,
  currentRole: "Admin",
  currentCompanyId: 11,
};

describe("requestCompanyScope", () => {
  it("uses the authenticated session company when none is supplied", () => {
    expect(resolveRequestCompanyId({ session })).toBe(11);
  });

  it("accepts a matching supplied company", () => {
    expect(resolveRequestCompanyId({ session, query: { companyId: "11" } })).toBe(11);
  });

  it("rejects a cross-company request", () => {
    expect(() => resolveRequestCompanyId({ session, body: { companyId: 12 } })).toThrow(CompanyIsolationError);
  });

  it("uses the Factory company on Factory addresses only", () => {
    const both = { ...session, factoryCompanyId: 12 };
    expect(resolveRequestCompanyId({ session: both, originalUrl: "/api/factory/insurance?x=1" })).toBe(12);
    expect(resolveRequestCompanyId({ session: both, originalUrl: "/api/properties/contracts" })).toBe(12);
    expect(resolveRequestCompanyId({ session: both, originalUrl: "/api/accounting-integrity/repair" })).toBe(11);
  });

  it("rejects missing authenticated company context", () => {
    expect(() => resolveSessionCompanyActor({ session: { userId: 7 } })).toThrow(CompanyIsolationError);
  });

  it("treats an empty supplied company as none and refuses an unusable one", () => {
    expect(resolveRequestCompanyId({ session, body: { companyId: "" } })).toBe(11);
    for (const companyId of ["abc", 0, -11, 11.5]) {
      expect(() => resolveRequestCompanyId({ session, body: { companyId } })).toThrow(CompanyIsolationError);
    }
  });

  it("accepts number and text user ids and refuses unusable ones", () => {
    const actorFor = (userId: string | number | null) =>
      resolveSessionCompanyActor({ session: { userId, currentCompanyId: 11 } });
    expect(actorFor(7)).toEqual({ userId: 7, role: "", companyId: 11 });
    expect(actorFor(" 3f1c-user ").userId).toBe("3f1c-user");
    for (const userId of [0, -7, 7.5, "  ", null]) {
      expect(() => actorFor(userId)).toThrow(CompanyIsolationError);
    }
  });

  it("recognizes only company-isolation errors", () => {
    expect(isCompanyIsolationError(new CompanyIsolationError("RESOURCE_COMPANY_INVALID"))).toBe(true);
    expect(isCompanyIsolationError(new Error("other error"))).toBe(false);
  });
});
