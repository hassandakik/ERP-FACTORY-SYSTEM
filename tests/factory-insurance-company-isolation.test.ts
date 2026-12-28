import { describe, expect, it } from "vitest";
import { resolveRequestCompanyId } from "../server/services/security/requestCompanyScope";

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

  // The insurance routes applying this scope, and posting through the central
  // engine, are exercised in tests/insurance-company-isolation-http.test.ts.
});
