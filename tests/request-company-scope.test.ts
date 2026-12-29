/** The company a request may act in comes from its session; a request that names another, or has no usable user, is refused. */
import { describe, expect, it } from "vitest";
import {
  isCompanyIsolationError,
  resolveRequestCompanyId,
  resolveSessionCompanyActor,
} from "../server/services/security/requestCompanyScope";

const session = { userId: "u-1", currentRole: "Manager", currentCompanyId: 7 };

function refusal(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    expect(isCompanyIsolationError(error)).toBe(true);
    return error;
  }
  throw new Error("the request was allowed");
}

describe("request company scope", () => {
  it("takes the user, role and company from the session", () => {
    expect(resolveSessionCompanyActor({ session })).toEqual({ userId: "u-1", role: "Manager", companyId: 7 });
    expect(resolveSessionCompanyActor({ session: { userId: 12, currentCompanyId: 7 } })).toEqual({
      userId: 12,
      role: "",
      companyId: 7,
    });
  });

  it.each([undefined, null, "", "  ", 0, -3, 1.5])("refuses a session whose user is %j", (userId) => {
    refusal(() => resolveSessionCompanyActor({ session: { ...session, userId } }));
  });

  it("refuses a request without a session or an active company", () => {
    refusal(() => resolveSessionCompanyActor({}));
    refusal(() => resolveSessionCompanyActor({ session: { userId: "u-1" } }));
  });

  it("accepts no company or the session's own, in the body or the query", () => {
    for (const request of [{}, { body: { companyId: "" } }, { body: { companyId: 7 } }, { query: { companyId: "7" } }])
      expect(resolveRequestCompanyId({ session, ...request })).toBe(7);
  });

  it.each([8, "8", "abc", 0, -7, 7.5])("refuses the requested company %j", (companyId) => {
    refusal(() => resolveRequestCompanyId({ session, body: { companyId } }));
  });
});
