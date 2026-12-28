import { beforeEach, describe, expect, it, vi } from "vitest";

interface SelectBuilder extends PromiseLike<unknown[]> {
  from(table: unknown): SelectBuilder;
  where(condition: unknown): SelectBuilder;
  orderBy(...columns: unknown[]): SelectBuilder;
  limit(count: number): SelectBuilder;
}

const harness = vi.hoisted(() => ({
  handlers: new Map<string, RouteTestHandler>(),
  selectResults: [] as unknown[][],
  dbSelect: vi.fn(),
  dueInputs: vi.fn(),
  getFactoryCompanyId: vi.fn(),
}));

function makeSelectBuilder(result: unknown[]) {
  const rows = Promise.resolve(result);
  const builder: SelectBuilder = {
    from: vi.fn(() => builder),
    where: vi.fn(() => builder),
    orderBy: vi.fn(() => builder),
    limit: vi.fn(() => builder),
    then: rows.then.bind(rows),
  };
  return builder;
}

vi.mock("../server/auth", () => ({
  requireAuth: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock("../server/lib/logger", () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock("../server/lib/dateUtils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/lib/dateUtils")>()),
  getClientDate: () => "2026-11-28",
}));
vi.mock("../server/db", () => ({
  db: {
    select: harness.dbSelect,
  },
  // loadWorkerPayInputs reads every worker's due inputs in one pool query.
  pool: { query: async () => ({ rows: (await harness.dueInputs()) ?? [] }) },
}));
vi.mock("../server/routes/payroll/core/_helpers", () => ({
  getFactoryCompanyId: harness.getFactoryCompanyId,
}));
vi.mock("drizzle-orm", () => ({
  and: (...conditions: unknown[]) => ({ type: "and", conditions }),
  eq: (column: unknown, value: unknown) => ({ type: "eq", column, value }),
  gte: (column: unknown, value: unknown) => ({ type: "gte", column, value }),
  lte: (column: unknown, value: unknown) => ({ type: "lte", column, value }),
  desc: (column: unknown) => ({ type: "desc", column }),
  inArray: (column: unknown, values: unknown[]) => ({ type: "inArray", column, values }),
}));
vi.mock("@shared/schema", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@shared/schema")>()),
  companies: { id: "companies.id" },
  factoryWorkers: {
    id: "factoryWorkers.id",
    companyId: "factoryWorkers.companyId",
    active: "factoryWorkers.active",
  },
  factoryPayrolls: {
    workerId: "factoryPayrolls.workerId",
    companyId: "factoryPayrolls.companyId",
    periodEnd: "factoryPayrolls.periodEnd",
    status: "factoryPayrolls.status",
  },
  factoryWorkerAdvances: {
    companyId: "factoryWorkerAdvances.companyId",
    fullyPaid: "factoryWorkerAdvances.fullyPaid",
    advanceDate: "factoryWorkerAdvances.advanceDate",
  },
  factoryWorkerDeductions: {
    companyId: "factoryWorkerDeductions.companyId",
    applied: "factoryWorkerDeductions.applied",
  },
  factoryAttendance: {
    companyId: "factoryAttendance.companyId",
    attendanceDate: "factoryAttendance.attendanceDate",
    workerId: "factoryAttendance.workerId",
  },
}));

import { registerWorkerAmountDueRoutes } from "../server/routes/payroll/core/registerWorkerAmountDueRoutes";
import { registerPayrollPreviewRoutes } from "../server/routes/payroll/core/preview";
import type { Express } from "express";
import { captureRouteHandlers, type RouteTestHandler } from "./helpers/fakeRouteApp";
import { defined } from "@shared/defined";

/** Keeps each registered route's final handler, keyed by path. */
function recordHandlers(register: (app: Express) => void) {
  for (const [key, handler] of captureRouteHandlers(register)) {
    harness.handlers.set(key.slice(key.indexOf(" ") + 1), handler);
  }
}

describe("factory payroll preview route behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    harness.handlers.clear();
    harness.selectResults.splice(0);
    harness.dbSelect.mockImplementation(() => makeSelectBuilder(harness.selectResults.shift() ?? []));
    harness.getFactoryCompanyId.mockReturnValue(4);

    recordHandlers(registerPayrollPreviewRoutes);
  });

  it("matches Due Today to the default preview for the unpaid period, including missing days, leave and deductions", async () => {
    recordHandlers(registerWorkerAmountDueRoutes);
    const workers = [
      { id: 91, baseSalary: "500", transportAllowance: "80", payFrequency: "Monthly" },
      { id: 92, baseSalary: "900", transportAllowance: "120", payFrequency: "Monthly" },
      { id: 93, baseSalary: "100", transportAllowance: "0", payFrequency: "Monthly" },
    ];
    const attendance = [
      ...Array.from({ length: 24 }, (_, i) => ({
        workerId: 91,
        attendanceDate: `2026-11-${String(i + 1).padStart(2, "0")}`,
        status: "Present",
      })),
      { workerId: 91, attendanceDate: "2026-11-25", status: "Leave" },
      { workerId: 91, attendanceDate: "2026-11-26", status: "Absent" },
      { workerId: 93, attendanceDate: "2026-11-01", status: "Half Day" },
    ];
    const deductions = [{ workerId: 93, amount: "10" }];
    harness.dueInputs.mockResolvedValueOnce(
      workers.map((worker) => ({
        ...worker,
        periodStart: "2026-11-01",
        lastPaidThrough: "2026-10-31",
        advanceBalance: worker.id === 91 ? "200" : "0",
        pendingDeductions: worker.id === 93 ? "10" : "0",
        attendance:
          worker.id === 91
            ? [
                { status: "Present", count: 24 },
                { status: "Leave", count: 1 },
                { status: "Absent", count: 1 },
              ]
            : worker.id === 93
              ? [{ status: "Half Day", count: 1 }]
              : [],
      }))
    );
    const dueRes = { status: vi.fn(), json: vi.fn() };
    dueRes.status.mockReturnValue(dueRes);
    await defined(harness.handlers.get("/api/factory/workers/amount-due"), "/api/factory/workers/amount-due handler")(
      { query: {} },
      dueRes
    );
    expect(dueRes.status).not.toHaveBeenCalled();
    const [due] = dueRes.json.mock.calls[0];
    harness.selectResults.push(
      workers,
      attendance,
      [{ workerId: 91, remainingBalance: "200", repaymentType: "salary_deduction" }],
      deductions
    );
    const previewRes = { status: vi.fn(), json: vi.fn() };
    previewRes.status.mockReturnValue(previewRes);
    await defined(harness.handlers.get("/api/factory/payrolls/preview"), "/api/factory/payrolls/preview handler")(
      { body: { periodStart: "2026-11-01", periodEnd: "2026-11-28" } },
      previewRes
    );
    const [preview] = previewRes.json.mock.calls[0];
    expect(due[91]).toMatchObject({
      periodStart: "2026-11-01",
      periodEnd: "2026-11-28",
      presentDays: 25,
      absenceDays: 1,
      base: 416.67,
      transport: 66.67,
      advanceDeducted: 200,
      net: 283.34,
    });
    // Without attendance, pay and transport both follow the calendar: 120 × 28 / 30.
    expect(due[92]).toMatchObject({ attendanceRecorded: false, base: 840, transport: 112, net: 952 });
    expect(due[93]).toMatchObject({ presentDays: 0.5, pendingDeductions: 10, net: -8.33 });
    for (const row of preview) {
      expect(due[row.id]).toMatchObject({
        base: row.base,
        transport: row.transport,
        presentDays: row.presentDays,
        absenceDays: row.absentDays,
        advanceDeducted: row.advanceDeduction,
        pendingDeductions: row.pendingDeductions,
        net: row.net,
      });
    }
  });

  it("calculates attendance-prorated monthly pay, transport, salary advances, loans, deductions, and other frequencies", async () => {
    harness.selectResults.push(
      [
        {
          id: 1,
          employeeCode: "FAC-001",
          fullName: "Monthly Worker",
          position: "Pressing",
          baseSalary: "1000",
          payFrequency: "Monthly",
          salaryType: "Monthly",
          transportAllowance: "90",
        },
        {
          id: 2,
          fullName: "Daily Worker",
          position: "Sorting",
          baseSalary: "20",
          payFrequency: "Daily",
          salaryType: "Daily",
          transportAllowance: "60",
        },
        {
          id: 3,
          fullName: "Weekly Worker",
          position: "Loading",
          baseSalary: "700",
          payFrequency: "Weekly",
          salaryType: "Monthly",
          transportAllowance: "0",
        },
        {
          id: 4,
          fullName: "Biweekly Worker",
          position: "Loading",
          baseSalary: "1400",
          payFrequency: "Bi-Weekly",
          salaryType: "Monthly",
          transportAllowance: "0",
        },
      ],
      [
        { workerId: 1, attendanceDate: "2026-04-03", status: "Absent" },
        { workerId: 1, attendanceDate: "2026-04-01", status: "Present" },
        { workerId: 1, attendanceDate: "2026-04-02", status: "Half Day" },
      ],
      [
        {
          id: 10,
          workerId: 1,
          advanceDate: "2026-03-01",
          amount: "200",
          remainingBalance: "200",
          notes: "salary advance",
          repaymentType: "salary_deduction",
        },
        {
          id: 11,
          workerId: 1,
          advanceDate: "2026-03-02",
          amount: "300",
          remainingBalance: "300",
          notes: "manual loan",
          repaymentType: "manual_repayment",
        },
      ],
      [
        {
          id: 20,
          workerId: 1,
          amount: "30",
          reason: "uniform",
          deductionDate: "2026-04-05",
        },
      ]
    );

    const req = {
      body: {
        companyId: 4,
        periodStart: "2026-04-01",
        periodEnd: "2026-04-15",
        daysCount: "15",
        bonusPerWorker: "50",
        transportOverrides: { "2": "45" },
      },
    };
    const res = { status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);

    await defined(harness.handlers.get("/api/factory/payrolls/preview"), "/api/factory/payrolls/preview handler")(
      req,
      res
    );

    expect(res.json).toHaveBeenCalledOnce();
    const [rows] = res.json.mock.calls[0];

    expect(rows[0]).toMatchObject({
      id: 1,
      employeeCode: "FAC-001",
      // 1.5 attended days of 30 at 1000/month; transport 90 × 1.5 / 30.
      base: 50,
      bonus: 50,
      transport: 4.5,
      transportMonthly: 90,
      // The salary advance takes the whole gross, as generate-bulk does.
      advanceDeduction: 104.5,
      totalAdvanceBalance: 200,
      pendingDeductions: 30,
      totalLoanBalance: 300,
      net: -30,
      totalWorkingDays: 30,
      presentDays: 1.5,
      absentDays: 1.5,
    });
    expect(rows[0].presentDates).toEqual([{ date: "2026-04-01", status: "Present" }]);
    expect(rows[0].halfDayDates).toEqual([{ date: "2026-04-02", status: "Half Day" }]);
    expect(rows[0].absentDates).toEqual([{ date: "2026-04-03", status: "Absent" }]);
    expect(rows[0].pendingAdvances).toHaveLength(1);
    expect(rows[0].outstandingLoans).toHaveLength(1);

    // The monthly override of 45 is prorated for half of April.
    expect(rows[1]).toMatchObject({ id: 2, base: 300, transport: 22.5, bonus: 50, net: 372.5 });
    expect(rows[2]).toMatchObject({ id: 3, base: 1500, bonus: 50, net: 1550 });
    expect(rows[3]).toMatchObject({ id: 4, base: 1500, bonus: 50, net: 1550 });
  });

  it("honors explicit worker IDs and uses calendar-day monthly fallback when attendance is absent", async () => {
    harness.selectResults.push(
      [
        {
          id: 9,
          fullName: "No Attendance",
          position: null,
          baseSalary: "900",
          payFrequency: "Monthly",
          salaryType: "Monthly",
          transportAllowance: "120",
        },
      ],
      [],
      [],
      []
    );

    const req = {
      body: {
        workerIds: [9],
        periodStart: "2026-05-01",
        periodEnd: "2026-05-15",
      },
    };
    const res = { status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);

    await defined(harness.handlers.get("/api/factory/payrolls/preview"), "/api/factory/payrolls/preview handler")(
      req,
      res
    );

    expect(harness.getFactoryCompanyId).toHaveBeenCalledWith(req);
    expect(res.json).toHaveBeenCalledWith([
      expect.objectContaining({
        id: 9,
        // 900 × 15 / 31 = 435.483… taken at cents.
        base: 435.48,
        // 120 × 15 / 31, like the salary.
        transport: 58.06,
        net: 493.54,
        presentDays: 0,
        absentDays: 0,
        totalWorkingDays: 31,
      }),
    ]);
  });

  it("shows the amounts generate-bulk stores: weekly rates, cents, and exact sums", async () => {
    harness.selectResults.push(
      [
        {
          id: 5,
          fullName: "Weekly Rate Worker",
          baseSalary: "3000",
          weeklySalary: "700",
          payFrequency: "Weekly",
          salaryType: "Monthly",
          transportAllowance: "0",
        },
        {
          id: 6,
          fullName: "One Day Worker",
          baseSalary: "1000",
          payFrequency: "Monthly",
          salaryType: "Monthly",
          transportAllowance: "50",
        },
      ],
      [{ workerId: 6, attendanceDate: "2026-04-01", status: "Present" }],
      [],
      []
    );

    const req = { body: { companyId: 4, periodStart: "2026-04-01", periodEnd: "2026-04-14", daysCount: "14" } };
    const res = { status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);

    await defined(harness.handlers.get("/api/factory/payrolls/preview"), "/api/factory/payrolls/preview handler")(
      req,
      res
    );

    const [rows] = res.json.mock.calls[0];
    // Weekly pay comes from weeklySalary (700 × 14 / 7), not the monthly base salary.
    expect(rows[0]).toMatchObject({ id: 5, base: 1400, net: 1400 });
    // 1000 / 30 = 33.333… → 33.33 and 50 / 30 = 1.666… → 1.67; the net is their exact sum.
    expect(rows[1]).toMatchObject({ id: 6, base: 33.33, transport: 1.67, net: 35 });
  });

  it("rejects a bonus that is not a number", async () => {
    const res = { status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);

    await defined(harness.handlers.get("/api/factory/payrolls/preview"), "/api/factory/payrolls/preview handler")(
      { body: { companyId: 4, periodStart: "2026-04-01", periodEnd: "2026-04-14", bonusPerWorker: "abc" } },
      res
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ message: "Invalid amount" });
    expect(harness.dbSelect).not.toHaveBeenCalled();
  });

  it("rejects missing company or period before reading payroll data", async () => {
    harness.getFactoryCompanyId.mockReturnValue(null);
    const noCompanyRes = { status: vi.fn(), json: vi.fn() };
    noCompanyRes.status.mockReturnValue(noCompanyRes);

    await defined(harness.handlers.get("/api/factory/payrolls/preview"), "/api/factory/payrolls/preview handler")(
      { body: {} },
      noCompanyRes
    );
    expect(noCompanyRes.status).toHaveBeenCalledWith(400);
    expect(noCompanyRes.json).toHaveBeenCalledWith({ message: "No company selected" });
    expect(harness.dbSelect).not.toHaveBeenCalled();

    harness.getFactoryCompanyId.mockReturnValue(4);
    const noPeriodRes = { status: vi.fn(), json: vi.fn() };
    noPeriodRes.status.mockReturnValue(noPeriodRes);
    await defined(harness.handlers.get("/api/factory/payrolls/preview"), "/api/factory/payrolls/preview handler")(
      { body: {} },
      noPeriodRes
    );
    expect(noPeriodRes.status).toHaveBeenCalledWith(400);
    expect(noPeriodRes.json).toHaveBeenCalledWith({ message: "Period dates required" });
    expect(harness.dbSelect).not.toHaveBeenCalled();
  });
});
