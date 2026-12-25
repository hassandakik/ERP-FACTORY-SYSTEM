import { describe, expect, it } from "vitest";

import { replyToPermissionContextError } from "../server/lib/permissionContextReply";
import { ActiveCompanyPermissionContextError } from "../server/services/security/activeCompanyPermissionContext";

function send(error: unknown) {
  const sent: { status?: number; body?: unknown } = {};
  const response = {
    status(code: number) {
      sent.status = code;
      return { json: (body: unknown) => (sent.body = body) };
    },
  };
  return { answered: replyToPermissionContextError(response, error), ...sent };
}

describe("replyToPermissionContextError", () => {
  it("answers with the error's own status, code and message", () => {
    expect(
      send(new ActiveCompanyPermissionContextError("Select a company", 401, "ACTIVE_COMPANY_CONTEXT_REQUIRED"))
    ).toEqual({
      answered: true,
      status: 401,
      body: { code: "ACTIVE_COMPANY_CONTEXT_REQUIRED", message: "Select a company" },
    });
    expect(
      send(new ActiveCompanyPermissionContextError("No role in this company", 403, "ACTIVE_COMPANY_ROLE_REQUIRED"))
    ).toEqual({
      answered: true,
      status: 403,
      body: { code: "ACTIVE_COMPANY_ROLE_REQUIRED", message: "No role in this company" },
    });
  });

  it("leaves every other error to the route", () => {
    expect(send(new Error("Database is down"))).toEqual({ answered: false });
    expect(send({ status: 403, code: "ACTIVE_COMPANY_ROLE_REQUIRED", message: "not the error" })).toEqual({
      answered: false,
    });
  });
});
