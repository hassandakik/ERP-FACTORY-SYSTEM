/**
 * The ledger monthly summary and voucher drill-down sum exactly: credits of
 * 0.10 and 0.20 in a month are 0.30 (the float sum was 0.30000000000000004),
 * and the opening balance keeps its credit-positive sign.
 */
import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { ledgerVoucherDateRange } from "../server/routes/reports/ledgerVoucherDateRange";

const results: unknown[][] = [];
const whereClauses: SQL[] = [];
vi.mock("../server/auth", () => ({ requireAuth: () => undefined, requireNonPOS: () => undefined }));
vi.mock("../server/db", () => {
  const chain = (): Record<string, unknown> => {
    const q: Record<string, unknown> = {};
    for (const step of ["from", "innerJoin", "orderBy"]) q[step] = () => q;
    q.where = (predicate: SQL) => {
      whereClauses.push(predicate);
      return q;
    };
    q.execute = async () => results.shift() ?? [];
    return q;
  };
  return { db: { select: () => chain() } };
});

import { registerReportsLedgerRoutes } from "../server/routes/reports/reportsLedgerRoutes";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";
import type { Request, Response } from "express";

/** The part of Express's response the ledger routes write to. */
interface JsonResponse {
  status(code: number): JsonResponse;
  json(body: unknown): JsonResponse;
}

/** The ledger report JSON fields these tests read. */
interface LedgerBody {
  months: unknown[];
  vouchers: Array<{ runningBalance: number }>;
  [key: string]: unknown;
}

async function call(path: string, params: Record<string, string>, query: Record<string, string> = {}) {
  let body: unknown;
  const res: JsonResponse = {
    status: () => res,
    json: (value: unknown) => {
      body = value;
      return res;
    },
  };
  const req: RequestDouble = { params, query, session: { currentCompanyId: 7 } };
  await routeHandler(appWithRoutes(registerReportsLedgerRoutes), `GET ${path}`)(
    req as Request,
    res as Response,
    () => undefined
  );
  return body as LedgerBody;
}

describe("ledger reports", () => {
  it("uses UTC-independent month defaults and rejects partial, invalid and reversed ranges", () => {
    expect(ledgerVoucherDateRange(2024, 2, undefined, undefined)).toEqual({
      startDate: "2024-02-01",
      endDate: "2024-02-29",
    });
    expect(ledgerVoucherDateRange(2026, 12, undefined, undefined)).toEqual({
      startDate: "2026-12-01",
      endDate: "2026-12-31",
    });
    expect(ledgerVoucherDateRange(2026, 13, undefined, undefined)).toBeNull();
    expect(ledgerVoucherDateRange(2026, 2, "2026-02-29", "2026-03-01")).toBeNull();
    expect(ledgerVoucherDateRange(2026, 2, "2026-03-01", undefined)).toBeNull();
    expect(ledgerVoucherDateRange(2026, 2, ["2026-02-01"], "2026-02-02")).toBeNull();
    expect(ledgerVoucherDateRange(2026, 2, "2026-02-02", "2026-02-01")).toBeNull();
  });

  it("binds the company and selected inclusive dates and preserves carry-forward on an empty period", async () => {
    whereClauses.length = 0;
    results.push(
      [{ id: 5, code: "L1", name: "Ledger", openingBalance: "1.10", openingBalanceSide: "Dr" }],
      [{ debit: "0", credit: "0.20" }],
      []
    );
    const body = await call(
      "/api/reports/ledger-vouchers/:accountId/:year/:month",
      {
        accountId: "5",
        year: "2026",
        month: "3",
      },
      { startDate: "2026-04-07", endDate: "2026-04-09" }
    );
    expect(body).toMatchObject({
      companyId: 7,
      startDate: "2026-04-07",
      endDate: "2026-04-09",
      vouchers: [],
      openingBalance: -0.9,
      closingBalance: -0.9,
      totals: { debit: 0, credit: 0 },
    });
    const dialect = new PgDialect();
    const [account, opening, period] = whereClauses.map((predicate) => dialect.sqlToQuery(predicate));
    expect(account.params).toEqual([5, 7]);
    expect(opening.params).toEqual([5, 7, false, "2026-04-07"]);
    expect(opening.sql).toMatch(/"voucher_date" < /);
    expect(period.params).toEqual([5, 7, false, "2026-04-07", "2026-04-09"]);
    expect(period.sql).toMatch(/"voucher_date" >= .*"voucher_date" <= /);
  });

  it("rejects an invalid period before reading ledger records", async () => {
    whereClauses.length = 0;
    const body = await call(
      "/api/reports/ledger-vouchers/:accountId/:year/:month",
      {
        accountId: "5",
        year: "2026",
        month: "3",
      },
      { startDate: "2026-03-05" }
    );
    expect(body).toEqual({ message: "Invalid ledger date range" });
    expect(whereClauses).toHaveLength(0);
  });

  it("sums the monthly summary exactly", async () => {
    results.push(
      [{ id: 5, code: "L1", name: "Ledger", openingBalance: "1.10", openingBalanceSide: "Dr" }],
      [{ debit: "0", credit: "0.20" }],
      [
        { voucherId: 1, date: "2026-03-05", debit: "0", credit: "0.10" },
        { voucherId: 2, date: "2026-03-06", debit: "0", credit: "0.20" },
      ]
    );
    const body = await call(
      "/api/reports/ledger-monthly-summary/:accountId",
      { accountId: "5" },
      { startDate: "2026-01-01", endDate: "2026-12-31" }
    );

    expect(body.openingBalance).toBe(-0.9);
    expect(body.months[2]).toMatchObject({ credit: 0.3, closingBalance: -0.6 });
    expect(body.grandTotal).toEqual({ debit: 0, credit: 0.3, closingBalance: -0.6 });
  });

  it("sums the month's vouchers exactly", async () => {
    results.push(
      [{ id: 5, code: "L1", name: "Ledger", openingBalance: "0", openingBalanceSide: "Cr" }],
      [],
      [
        { entryId: 1, voucherId: 1, date: "2026-03-05", debit: "0", credit: "0.10", narration: "a" },
        { entryId: 2, voucherId: 2, date: "2026-03-06", debit: "0", credit: "0.20", narration: "b" },
      ]
    );
    const body = await call("/api/reports/ledger-vouchers/:accountId/:year/:month", {
      accountId: "5",
      year: "2026",
      month: "3",
    });

    expect(body.totals).toEqual({ debit: 0, credit: 0.3 });
    expect(body.vouchers.map((line: { runningBalance: number }) => line.runningBalance)).toEqual([0.1, 0.3]);
    expect(body.closingBalance).toBe(0.3);
  });
});
