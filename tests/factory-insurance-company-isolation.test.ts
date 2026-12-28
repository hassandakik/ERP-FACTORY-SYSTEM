import { describe, expect, it } from "vitest";
import {
  isCompanyIsolationError,
  resolveRequestCompanyId,
  resolveSessionCompanyActor,
} from "../server/services/security/requestCompanyScope";

describe("factory insurance company isolation", () => {
  const request = {
    originalUrl: "/api/factory/insurance",
    session: { userId: 1, currentRole: "Admin", factoryCompanyId: 10 },
    body: {},
    query: {},
  };

  it("accepts the active session company", () => {
    expect(resolveRequestCompanyId(request)).toBe(10);
  });

  it("denies a request-supplied cross-company id even for Admin", () => {
    expect(() => resolveRequestCompanyId({ ...request, body: { companyId: 11 } })).toThrowError();
  });

  it.each([{ body: { companyId: "10" } }, { query: { companyId: "10" } }, { body: { companyId: "" } }])(
    "accepts a request that names the active company, or none: %j",
    (sent) => {
      expect(resolveRequestCompanyId({ ...request, ...sent })).toBe(10);
    }
  );

  it.each(["abc", "0", -3, 1.5])("refuses %j as a company id", (companyId) => {
    expect(() => resolveRequestCompanyId({ ...request, body: { companyId } })).toThrowError(
      expect.objectContaining({ code: "RESOURCE_COMPANY_INVALID" })
    );
  });

  it("takes the user from a text or numeric session id, and no role as no rights", () => {
    const session = { userId: " user-1 ", factoryCompanyId: 10 };
    expect(resolveSessionCompanyActor({ ...request, session })).toEqual({ userId: "user-1", role: "", companyId: 10 });
    expect(resolveSessionCompanyActor(request)).toEqual({ userId: 1, role: "Admin", companyId: 10 });
  });

  it.each([
    { userId: 0, factoryCompanyId: 10 },
    { userId: "  ", factoryCompanyId: 10 },
    { userId: null, factoryCompanyId: 10 },
    { userId: 1, factoryCompanyId: null },
    undefined,
  ])("refuses a session without a user or a company: %j", (session) => {
    let refusal: unknown;
    try {
      resolveSessionCompanyActor({ ...request, session });
    } catch (error) {
      refusal = error;
    }
    expect(isCompanyIsolationError(refusal)).toBe(true);
    expect(isCompanyIsolationError(new Error("other"))).toBe(false);
  });

  // The insurance routes applying this scope, and posting through the central
  // engine, are exercised in tests/insurance-company-isolation-http.test.ts.
});
