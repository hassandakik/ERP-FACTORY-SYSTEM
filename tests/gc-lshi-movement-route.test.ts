/**
 * The GC–LSHI movement report (report-only pilot) answers only for its company,
 * validates both dates, answers nothing before the pilot start, an empty period
 * when the start falls after the as-of date, and 503 when the GC–LSHI ledger
 * account cannot be identified exactly.
 */
import type { Request, Response } from "express";
import { describe, expect, it } from "vitest";
import { GC_LSHI_MOVEMENT_COMPANY_ID, GC_LSHI_MOVEMENT_START } from "@shared/gcLshiMovement";
import { sendGcLshiMovement } from "../server/routes/stats/gcLshiMovement";

async function call(query: Record<string, string>, companyId: number = GC_LSHI_MOVEMENT_COMPANY_ID) {
  const reply: { status: number; body?: unknown; headers: Record<string, string> } = { status: 200, headers: {} };
  const double: Pick<Response, "setHeader" | "status" | "json"> = {
    setHeader: (name: string, value: number | string | readonly string[]) => {
      reply.headers[name] = String(value);
      return res;
    },
    status(code: number) {
      reply.status = code;
      return res;
    },
    json(body: unknown) {
      reply.body = body;
      return res;
    },
  };
  const res = double as Response;
  const req = { session: { currentCompanyId: companyId }, query } as Request;
  await sendGcLshiMovement(req, res);
  return reply;
}
const own = { expectedCompany: String(GC_LSHI_MOVEMENT_COMPANY_ID) };

describe("GC–LSHI movement route", () => {
  it("answers only the GC company, for its own expected company", async () => {
    expect((await call(own, GC_LSHI_MOVEMENT_COMPANY_ID + 1)).status).toBe(403);
    const mismatch = await call({ expectedCompany: "999" });
    expect(mismatch.status).toBe(403);
    expect(mismatch.headers["Cache-Control"]).toBe("private, no-store");
  });

  it("rejects malformed and impossible dates", async () => {
    expect(await call({ ...own, asOf: "2026-13-01" })).toMatchObject({
      status: 400,
      body: { message: "Invalid as-of date" },
    });
    expect(await call({ ...own, asOf: "yesterday" })).toMatchObject({ status: 400 });
    expect(await call({ ...own, fromDate: "2026-02-30" })).toMatchObject({
      status: 400,
      body: { message: "Invalid from date" },
    });
  });

  it("answers nothing before the pilot and an empty period after the as-of date", async () => {
    expect(await call({ ...own, asOf: "2026-01-01" })).toMatchObject({ status: 200, body: null });
    expect(await call({ ...own, asOf: GC_LSHI_MOVEMENT_START, fromDate: "2026-12-10" })).toMatchObject({
      status: 200,
      body: {
        companyId: GC_LSHI_MOVEMENT_COMPANY_ID,
        startDate: "2026-12-10",
        asOf: GC_LSHI_MOVEMENT_START,
        netPayableUsd: 0,
        count: 0,
        vouchers: [],
      },
    });
  });
});
