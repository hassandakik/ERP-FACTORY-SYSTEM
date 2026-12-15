/**
 * Contract settlement prices earned pay exactly: 1.3 hours at 0.35/hour is
 * 0.455, reported and stored as 0.46. The float product 0.45499999999999996
 * printed 0.45.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../server/routes/factory-workers/_helpers", () => ({
  checkFactoryWorkerContractAccess: () => true,
  computeMonthlyPay: () => 0,
  computeMonthlyPayFromAttendance: () => 0,
  getFactoryCompanyId: () => 7,
  writeDaybookEntry: async () => undefined,
}));
vi.mock("../server/lib/factoryWorkerCategoryMembership", () => ({ removeFactoryWorkerFromCategories: async () => [] }));

import { getTableName } from "drizzle-orm";
import { registerFactoryWorkerBaleSettleRoutes } from "../server/routes/factory-workers/bales-settle";
import type { RequestHandler, Response } from "express";
import type { Database } from "../server/db";
import { captureRouteHandlers } from "./helpers/fakeRouteApp";
import { defined } from "@shared/defined";

const worker = {
  id: 5,
  fullName: "Test Worker",
  active: true,
  payFrequency: "Hourly",
  salaryType: "Monthly",
  hourlyRate: "0.35",
  baseSalary: "0",
  contractStartDate: null,
  dateJoined: null,
};

function fakeDb() {
  const chain = (value: unknown) => {
    const q: Record<string, unknown> = {};
    for (const step of ["where", "orderBy", "limit"]) q[step] = () => q;
    q.then = (resolve: (v: unknown) => unknown, reject: (r: unknown) => unknown) =>
      Promise.resolve(value).then(resolve, reject);
    return q;
  };
  const double: Pick<Database, "select"> = {
    select: vi.fn().mockImplementation(() => ({
      from: (table: never) => chain(getTableName(table) === "factory_workers" ? [worker] : []),
    })),
  };
  return double as Database;
}

describe("worker contract settlement", () => {
  it("prices hourly pay exactly in the dry run", async () => {
    const passAuth: RequestHandler = () => undefined;
    const handlers = captureRouteHandlers((app) => registerFactoryWorkerBaleSettleRoutes(app, passAuth, fakeDb()));
    let body: Record<string, unknown> = {};
    const double: Pick<Response, "status" | "json"> = {
      status: () => res,
      json: (value: typeof body) => {
        body = value;
        return res;
      },
    };
    const res = double as Response;
    await defined(
      handlers.get("POST /api/factory/workers/:id/settle-and-end"),
      "POST /api/factory/workers/:id/settle-and-end handler"
    )(
      {
        params: { id: "5" },
        body: { startDate: "2026-09-01", endDate: "2026-09-30", hoursWorked: "1.3", dryRun: true },
        session: {},
      },
      res
    );

    expect(body).toMatchObject({ earned: "0.46", paid: "0.00", advances: "0.00", balance: "0.46", dryRun: true });
  });
});
