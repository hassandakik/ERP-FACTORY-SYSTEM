import { describe, expect, it } from "vitest";

import { knownError, knownErrorReply } from "../server/lib/knownErrorReply";

class RouteError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number
  ) {
    super(message);
  }
}
class SaleError extends Error {
  constructor(
    message: string,
    readonly code: string
  ) {
    super(message);
  }
}
class PlanError extends Error {}

const reply = knownErrorReply([
  knownError(RouteError),
  knownError(SaleError, { conflicts: ["TOO_MUCH"] }),
  knownError(PlanError, { status: 422, code: "PLAN_INVALID" }),
]);

function send(error: unknown, answer = reply) {
  const sent: { status?: number; body?: unknown } = {};
  const response = {
    status(code: number) {
      sent.status = code;
      return { json: (body: unknown) => (sent.body = body) };
    },
  };
  return { known: answer(response, error), ...sent };
}

describe("known error reply", () => {
  it("uses the error's own status and code", () => {
    expect(send(new RouteError("Not ready", "NOT_READY", 409))).toEqual({
      known: true,
      status: 409,
      body: { code: "NOT_READY", message: "Not ready" },
    });
  });

  it("answers listed conflicts with 409 and the error's other codes with 400", () => {
    expect(send(new SaleError("Too much", "TOO_MUCH")).status).toBe(409);
    expect(send(new SaleError("Bad", "BAD_INPUT")).status).toBe(400);
  });

  it("uses a fixed code or a computed status when the table gives one", () => {
    expect(send(new PlanError("No plan"))).toMatchObject({
      status: 422,
      body: { code: "PLAN_INVALID", message: "No plan" },
    });
    const computed = knownErrorReply([
      knownError(SaleError, { status: (error) => (error.code === "BAD_INPUT" ? 400 : 409) }),
    ]);
    expect(send(new SaleError("Bad", "BAD_INPUT"), computed).status).toBe(400);
    expect(send(new SaleError("Other", "OTHER"), computed).status).toBe(409);
  });

  it("sends nothing for an unknown error", () => {
    expect(send(new Error("boom"))).toEqual({ known: false });
  });

  it("answers a closed accounting period only when asked to", () => {
    const closed = Object.assign(new Error("closed"), { code: "EPL01" });
    expect(send(closed).known).toBe(false);
    expect(send(closed, knownErrorReply([], { closedPeriod: true }))).toMatchObject({
      known: true,
      status: 409,
      body: { code: "ACCOUNTING_PERIOD_CLOSED" },
    });
  });
});
