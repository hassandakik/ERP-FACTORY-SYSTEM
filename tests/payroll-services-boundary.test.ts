/**
 * Audit 4.2: payroll route logic moved into services with typed inputs and
 * typed refusals (PayrollServiceError) instead of `{ done, value }` steps that
 * answered through `res`. These call the services directly, with no request.
 */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { HttpError } from "../server/lib/httpError";
import {
  loadErpPayrollRun,
  payErpPayrollRun,
  updateErpPayrollRunDraft,
} from "../server/services/payroll/erpPayrollRunUpdate";
import { generateBulkFactoryPayrolls } from "../server/services/payroll/factoryPayrollBulkGeneration";
import { updateFactoryPayroll } from "../server/services/payroll/factoryPayrollUpdate";
import { PayrollServiceError } from "../server/services/payroll/payrollServiceError";
import { loadWorkerStatementData } from "../server/services/payroll/workerStatementData";

const MISSING = 2_000_000_000;
const NO_ACTOR = { session: null };

async function refusal(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e
  );
  expect(error).toBeInstanceOf(PayrollServiceError);
  const refused = error as PayrollServiceError;
  return { status: refused.statusCode, message: refused.message, details: refused.details };
}

describe("payroll service boundaries", () => {
  it("is an HttpError so generic route handlers answer its status", () => {
    const error = new PayrollServiceError(409, "x", { employee: "A" });
    expect(error).toBeInstanceOf(HttpError);
    expect(error.statusCode).toBe(409);
    expect(error.details).toEqual({ employee: "A" });
  });

  it("refuses an ERP payroll run of another company with 404", async () => {
    expect(await refusal(loadErpPayrollRun(MISSING, MISSING))).toEqual({
      status: 404,
      message: "Payroll run not found",
      details: {},
    });
    expect(
      (
        await refusal(
          payErpPayrollRun({ companyId: MISSING, runId: MISSING, paymentAccountId: 1, actor: { reason: null } })
        )
      ).status
    ).toBe(404);
    expect((await refusal(updateErpPayrollRunDraft({ companyId: MISSING, runId: MISSING, notes: "x" }))).status).toBe(
      404
    );
  });

  it("refuses bulk generation without a period or with an unparsable bonus before touching data", async () => {
    expect(
      await refusal(generateBulkFactoryPayrolls({ companyId: MISSING, request: {}, actorSource: NO_ACTOR }))
    ).toMatchObject({ status: 400, message: "Period dates required" });
    expect(
      await refusal(
        generateBulkFactoryPayrolls({
          companyId: MISSING,
          request: { periodStart: "2026-01-01", periodEnd: "2026-01-31", bonusPerWorker: "abc" },
          actorSource: NO_ACTOR,
        })
      )
    ).toMatchObject({ status: 400, message: "Invalid amount" });
  });

  it("refuses a factory payroll or worker statement outside the company with 404", async () => {
    expect(
      await refusal(
        updateFactoryPayroll(db, {
          id: MISSING,
          companyId: MISSING,
          changes: { notes: "x" },
          clientDate: "2026-01-01",
          actor: { userId: "test", username: "test" },
        })
      )
    ).toMatchObject({ status: 404, message: "Payroll record not found" });
    expect(await refusal(loadWorkerStatementData({ companyId: MISSING, workerId: MISSING }))).toMatchObject({
      status: 404,
      message: "Worker not found",
    });
  });
});
