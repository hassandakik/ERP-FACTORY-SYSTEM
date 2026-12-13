/**
 * Two pure pieces behind finance reads:
 * - sendAgentStatementHistoryError maps the complete-history failures it owns
 *   (snapshot capacity, active-company context, HttpError) to their responses
 *   and leaves any other error to the caller's 500;
 * - beiraLedgerAmounts takes purchase and duty cost, and the supplier cutover
 *   reclassification, from the cutoff balances for the Beira comparison.
 */
import type { Response } from "express";
import { describe, expect, it } from "vitest";
import { sendAgentStatementHistoryError } from "../server/routes/accounts/sendAgentStatementHistory";
import { HistoryCapacityError } from "../server/lib/completeHistorySnapshot";
import { ActiveCompanyPermissionContextError } from "../server/services/security/activeCompanyPermissionContext";
import { HttpError } from "../server/lib/httpError";
import { beiraLedgerAmounts } from "../server/services/accounting/readBeiraNetPositionBasis";

function recordingResponse() {
  const sent: { status?: number; body?: unknown; headers: Record<string, string> } = { headers: {} };
  const res = {
    status(code: number) {
      sent.status = code;
      return res;
    },
    json(body: unknown) {
      sent.body = body;
      return res;
    },
    setHeader(name: string, value: string) {
      sent.headers[name] = value;
      return res;
    },
  };
  return { res: res as unknown as Response, sent };
}

describe("sendAgentStatementHistoryError", () => {
  it("answers a history that is too large to snapshot", () => {
    const { res, sent } = recordingResponse();
    expect(sendAgentStatementHistoryError(res, new HistoryCapacityError())).toBe(true);
    expect(sent.status).toBe(413);
  });

  it("answers a missing active-company context with its status and code", () => {
    const { res, sent } = recordingResponse();
    const error = new ActiveCompanyPermissionContextError("Select a company", 401, "ACTIVE_COMPANY_CONTEXT_REQUIRED");
    expect(sendAgentStatementHistoryError(res, error)).toBe(true);
    expect(sent).toMatchObject({
      status: 401,
      body: { message: "Select a company", code: "ACTIVE_COMPANY_CONTEXT_REQUIRED" },
    });
  });

  it("answers an HttpError with its status and message", () => {
    const { res, sent } = recordingResponse();
    expect(sendAgentStatementHistoryError(res, new HttpError(422, "Bad period"))).toBe(true);
    expect(sent).toMatchObject({ status: 422, body: { message: "Bad period" } });
  });

  it("leaves any other error to the caller", () => {
    const { res, sent } = recordingResponse();
    expect(sendAgentStatementHistoryError(res, new Error("database down"))).toBe(false);
    expect(sent.status).toBeUndefined();
  });
});

describe("beiraLedgerAmounts", () => {
  const accounts = [
    { id: 1, code: "PURCHASES" },
    { id: 2, code: "DUTIES" },
    { id: 3, code: "SALES" },
    { id: 4, code: "SUP-CUTOVER-13" },
    { id: 5, code: "DUTIES" },
  ];

  it("nets purchases and duties, ignores other and unbalanced accounts, and reverses the cutover clearing", () => {
    const balances = new Map([
      [1, { debit: 1000.004, credit: 100 }],
      [2, { debit: 250.5, credit: 0.5 }],
      [3, { debit: 9999, credit: 0 }],
      [4, { debit: 20, credit: 145.255 }],
    ]);
    expect(beiraLedgerAmounts(accounts, balances)).toEqual({
      purchaseAndDutyCost: 1150,
      supplierReclassification: 125.26,
    });
  });

  it("reports nothing when no balances exist or the clearing account is absent", () => {
    expect(beiraLedgerAmounts(accounts, new Map())).toEqual({ purchaseAndDutyCost: 0, supplierReclassification: 0 });
    expect(beiraLedgerAmounts([{ id: 1, code: "PURCHASES" }], new Map([[1, { debit: 5, credit: 0 }]]))).toEqual({
      purchaseAndDutyCost: 5,
      supplierReclassification: 0,
    });
  });
});
