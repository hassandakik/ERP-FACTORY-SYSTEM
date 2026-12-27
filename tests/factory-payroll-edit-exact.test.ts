/**
 * PATCH /api/factory/payroll/:id computes the edited payroll exactly and
 * stores each amount at the cent numeric(…, 2) keeps: an other bonus of 1.005
 * is 1.01 and the net moves by 1.01 (the float path stored 1.00).
 */
import { describe, expect, it, vi } from "vitest";
import { defined } from "@shared/defined";
import type { Table } from "drizzle-orm";
import type { Request, Response } from "express";
import type { Database, DbTransaction } from "../server/db";
import { appWithRoutes, routeHandler, type RequestDouble } from "./helpers/routeCapture";

interface PayrollFixture {
  totals: unknown;
  payroll: Record<string, unknown>;
  repayments?: unknown[];
  advance?: unknown;
}

const h = vi.hoisted(() => ({ d: null as PayrollFixture | null, writes: [] as unknown[] }));
vi.mock("../server/services/helpers/auditHelpers", () => ({
  logAudit: async (a: { changes: unknown }) => void h.writes.push(["audit", a.changes]),
}));
vi.mock("../server/routes/factory-payroll/_helpers", () => ({
  writeDaybookEntry: async (_d: unknown, e: { amountUsd: unknown }) => void h.writes.push(["daybook", e.amountUsd]),
}));
vi.mock("../server/services/payroll/_payrollAccountingHelper", () => ({
  rebuildPayrollGenVoucher: async () => void h.writes.push(["rebuild"]),
  findOrCreateLedger: async () => ({ id: 99 }),
}));
vi.mock("../server/services/payroll/productionBonusPayrollService", () => ({
  prepareProductionBonusesForPayroll: async () => undefined,
  getProductionBonusTotalsForPayrollIds: async () => new Map([[1, defined(h.d, "h.d").totals]]),
}));
vi.mock("../server/routes/factory/helpers/_helpers", () => ({ checkFactoryAdmin: () => true }));
vi.mock("../server/db", () => ({ db: {} }));

import { getTableName } from "drizzle-orm";
import { registerFactoryPayrollUpdateRoutes } from "../server/routes/factory-payroll/update";

const chain = (value: () => unknown) => {
  const q: Record<string, unknown> = {};
  // "for": the edit locks the payroll row (wave 7: one transaction).
  for (const step of ["where", "returning", "for"]) q[step] = () => q;
  q.then = (ok: (value: unknown) => unknown, bad: (reason: unknown) => unknown) =>
    Promise.resolve().then(value).then(ok, bad);
  return q;
};
/** The database members the payroll edit calls. */
interface PayrollDbDouble {
  select?(fields?: unknown): unknown;
  update?(table: Table): unknown;
  delete?(table: Table): unknown;
  transaction?(fn: (tx: DbTransaction) => unknown): unknown;
}
/** The response members the payroll edit calls. */
interface PayrollResponseDouble {
  status(code: number): PayrollResponseDouble;
  json(body: Record<string, unknown>): PayrollResponseDouble;
}
const dbDouble: PayrollDbDouble = {
  select: () => ({
    from: (t: Table) =>
      chain(() => {
        const n = getTableName(t);
        if (n === "factory_payrolls") return [defined(h.d, "h.d").payroll];
        if (n === "factory_advance_repayments") return defined(h.d, "h.d").repayments;
        if (n === "factory_worker_advances") return [defined(h.d, "h.d").advance];
        return [];
      }),
  }),
  update: (t: Table) => ({
    set: (v: Record<string, unknown>) => {
      const { approvedAt, ...rest } = v;
      h.writes.push(["update", getTableName(t), rest]);
      return chain(() => [{ id: 1, ...rest }]);
    },
  }),
  delete: (t: Table) => ({
    where: () => {
      h.writes.push(["delete", getTableName(t)]);
      return Promise.resolve();
    },
  }),
  transaction: async (fn: (tx: DbTransaction) => unknown): Promise<unknown> => fn(tx),
};
const db = dbDouble as Database;
const tx = dbDouble as DbTransaction;

const patchHandler = () =>
  routeHandler(
    appWithRoutes((app) => registerFactoryPayrollUpdateRoutes(app, (_req, _res, next) => next(), db)),
    "PATCH /api/factory/payroll/:id"
  );

describe("factory payroll edit", () => {
  it("stores half-cent edits at the cent Postgres would keep", async () => {
    // The handler is the last function in the chain (after requireAuth and validateRequest).
    const handler = patchHandler();
    h.d = {
      totals: { approved: 0, pending: 0, pendingCount: 0 },
      payroll: {
        id: 1,
        companyId: 7,
        workerId: 3,
        status: "DRAFT",
        bonuses: "0",
        deductions: "0",
        advances: "0",
        overtimePay: "0",
        overtimeHours: "0",
        netSalary: "100.00",
      },
    };
    h.writes = [];
    let body: Record<string, unknown> = {};
    const res: PayrollResponseDouble = {
      status: () => res,
      json: (value: Record<string, unknown>) => {
        body = value;
        return res;
      },
    };
    const request: RequestDouble = {
      params: { id: "1" },
      session: { currentCompanyId: 7, userId: "1" },
      body: { otherBonuses: "1.005" },
      headers: {},
    };
    await handler(request as Request, res as Response, () => undefined);
    // 1.005 is stored as 1.01 by numeric(…, 2); the float path wrote 1.00 and a net of 101.00.
    expect(body).toMatchObject({ bonuses: "1.01", netSalary: "101.01", otherBonuses: "1.01" });
  });

  it("rejects a value that does not parse", async () => {
    // The handler is the last function in the chain (after requireAuth and validateRequest).
    const handler = patchHandler();
    let status = 200;
    const res: PayrollResponseDouble = {
      status: (code: number) => {
        status = code;
        return res;
      },
      json: () => res,
    };
    const request: RequestDouble = {
      params: { id: "1" },
      session: { currentCompanyId: 7, userId: "1" },
      body: { deductions: "abc" },
      headers: {},
    };
    await handler(request as Request, res as Response, () => undefined);
    expect(status).toBe(400);
  });
});
