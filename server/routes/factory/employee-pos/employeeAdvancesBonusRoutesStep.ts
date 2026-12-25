// Extracted from ./employeeAdvancesBonusRoutes.ts: a stage of employeeAdvancesBonusRoutes.
import type { SQL } from "drizzle-orm";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { getClientDate } from "../../../lib/dateUtils";
import { sendHttpError } from "../../../lib/httpHandlers";
import type { Request, Response, Express } from "express";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { sql } from "drizzle-orm";
import { parseMoneyInput } from "../../../lib/money";
import { recordEmployeeAdvanceRepayment } from "../../../services/factory/employeeAdvanceRepayment";
import { createEmployeeAdvance, deleteEmployeeAdvance } from "../../../services/factory/employeeAdvancePosting";
import {
  factoryRequestSourceId,
  factorySessionActor,
} from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { sessionRetirementActor } from "../../../services/accounting/voucher-retirement/voucherRetirementHelpers";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { sendBoundedList, sendCompleteList } from "../../../lib/sqlListPage";

// The handlers parse ids with parseInt and amounts with parseMoneyInput and
// answer their own 400s for missing fields, so those stay optional here.
const numeric = z.union([z.number(), z.string()]);
const text = z.string().nullable().optional();
const advanceParams = z.strictObject({ id: stringParam });

const createEmployeeAdvanceInput = {
  query: emptyQuery,
  body: z.strictObject({
    employeeId: numeric.nullable().optional(),
    advanceDate: text,
    amount: numeric.nullable().optional(),
    cashAccountId: numeric.nullable().optional(),
    notes: text,
  }),
} satisfies RequestSchemas;

const repayEmployeeAdvanceInput = {
  params: advanceParams,
  query: emptyQuery,
  body: z.strictObject({
    repaymentDate: text,
    amount: numeric.nullable().optional(),
    cashAccountId: numeric.nullable().optional(),
    notes: text,
  }),
} satisfies RequestSchemas;

const deleteEmployeeAdvanceInput = {
  params: advanceParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

/** A posted id, or null when none was chosen. */
function optionalId(value: unknown): number | null {
  const id = parseInt(String(value ?? ""));
  return Number.isInteger(id) && id > 0 ? id : null;
}

function repaymentDateOrToday(req: Request, value: unknown): string {
  return typeof value === "string" && value ? value : getClientDate(req);
}

function employeeAdvanceList(companyId: number, empFilter: SQL, paidFilter: SQL) {
  return {
    rows: async (limit: number, offset: number) =>
      (
        await db.execute(sql`
        SELECT ea.*, e.first_name, e.last_name, e.code as employee_code,
               la.name as cash_account_name
        FROM employee_advances ea
        LEFT JOIN employees e ON e.id = ea.employee_id
        LEFT JOIN ledger_accounts la ON la.id = ea.cash_account_id
        WHERE ea.company_id = ${companyId}
          ${empFilter}
          ${paidFilter}
        ORDER BY ea.advance_date DESC, ea.id DESC
        LIMIT ${limit} OFFSET ${offset}
      `)
      ).rows,
    count: async () =>
      Number(
        (
          await db.execute<{ total: string }>(
            sql`SELECT COUNT(*) AS total FROM employee_advances ea WHERE ea.company_id = ${companyId} ${empFilter} ${paidFilter}`
          )
        ).rows[0]?.total ?? 0
      ),
  };
}

function advanceRepaymentList(companyId: number, advFilter: SQL) {
  return {
    rows: async (limit: number, offset: number) =>
      (
        await db.execute(sql`
        SELECT r.*, e.first_name, e.last_name, ea.amount as advance_amount, ea.advance_date
        FROM employee_advance_repayments r
        LEFT JOIN employees e ON e.id = r.employee_id
        LEFT JOIN employee_advances ea ON ea.id = r.advance_id
        WHERE r.company_id = ${companyId}
          ${advFilter}
        ORDER BY r.repayment_date DESC, r.id DESC
        LIMIT ${limit} OFFSET ${offset}
      `)
      ).rows,
    count: async () =>
      Number(
        (
          await db.execute<{ total: string }>(
            sql`SELECT COUNT(*) AS total FROM employee_advance_repayments r WHERE r.company_id = ${companyId} ${advFilter}`
          )
        ).rows[0]?.total ?? 0
      ),
  };
}

function employeeBonusList(companyId: number, empFilter: SQL) {
  return {
    rows: async (limit: number, offset: number) =>
      (
        await db.execute(sql`
        -- Preserve legacy snake_case fields while supplying the camelCase contract
        -- used by Payroll & Benefits > Employees > Bonuses. Read-only; no ledger writes.
        SELECT eb.*, eb.employee_id AS "employeeId",
               eb.bonus_date::text AS "bonusDate",
               e.first_name AS "firstName", e.last_name AS "lastName",
               e.code AS "employeeCode"
        FROM employee_bonuses eb
        LEFT JOIN employees e ON e.id = eb.employee_id AND e.company_id = eb.company_id
        WHERE eb.company_id = ${companyId}
          ${empFilter}
        ORDER BY eb.bonus_date DESC, eb.id DESC
        LIMIT ${limit} OFFSET ${offset}
      `)
      ).rows,
    count: async () =>
      Number(
        (
          await db.execute<{ total: string }>(
            sql`SELECT COUNT(*) AS total FROM employee_bonuses eb WHERE eb.company_id = ${companyId} ${empFilter}`
          )
        ).rows[0]?.total ?? 0
      ),
  };
}

export function employeeAdvancesBonusRoutesStep({ app }: { app: Express }) {
  app.get("/api/factory/employee-advances", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const { employeeId, status } = req.query as { employeeId?: string; status?: string };

      const empFilter = employeeId ? sql`AND ea.employee_id = ${parseInt(employeeId)}` : sql``;
      const paidFilter =
        status === "open" ? sql`AND ea.fully_paid = false` : status === "paid" ? sql`AND ea.fully_paid = true` : sql``;

      await sendCompleteList(req, res, employeeAdvanceList(companyId, empFilter, paidFilter));
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });

  app.post(
    "/api/factory/employee-advances",
    requireAuth,
    validateRequest(createEmployeeAdvanceInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const { employeeId, advanceDate, amount, cashAccountId, notes } = req.body;
        if (!employeeId || !advanceDate || !amount)
          return res.status(400).json({ message: "employeeId, advanceDate, amount required" });
        const amt = parseMoneyInput(amount);
        if (!amt || amt.lessThanOrEqualTo(0)) return res.status(400).json({ message: "Invalid amount" });

        const outcome = await createEmployeeAdvance({
          companyId,
          employeeId: parseInt(employeeId),
          advanceDate,
          amount: amt,
          cashAccountId: optionalId(cashAccountId),
          notes: notes || null,
          requestId: factoryRequestSourceId(req),
          actor: factorySessionActor(req),
        });
        if ("status" in outcome) return res.status(outcome.status).json({ message: outcome.message });
        res.status(201).json(outcome.advance);
      } catch (err: unknown) {
        sendHttpError(res, err);
      }
    }
  );

  app.post(
    "/api/factory/employee-advances/:id/repay",
    requireAuth,
    validateRequest(repayEmployeeAdvanceInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const advId = parseInt(req.params.id);
        const { repaymentDate, amount, cashAccountId, notes } = req.body;
        const amt = parseMoneyInput(amount);
        if (!amt || amt.lessThanOrEqualTo(0)) return res.status(400).json({ message: "Invalid amount" });

        const outcome = await recordEmployeeAdvanceRepayment({
          companyId,
          advanceId: advId,
          amount: amt,
          repaymentDate: repaymentDateOrToday(req, repaymentDate),
          cashAccountId: optionalId(cashAccountId),
          notes: notes || null,
          requestId: factoryRequestSourceId(req),
          actor: factorySessionActor(req),
        });
        if (outcome === null) return res.status(404).json({ message: "Advance not found" });
        if (typeof outcome !== "string") return res.status(outcome.status).json({ message: outcome.message });
        res.json({ message: "Repayment recorded", remaining: outcome });
      } catch (err: unknown) {
        sendHttpError(res, err);
      }
    }
  );

  app.get("/api/factory/employee-advance-repayments", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const { advanceId } = req.query as { advanceId?: string };
      const advFilter = advanceId ? sql`AND r.advance_id = ${parseInt(advanceId)}` : sql``;
      await sendBoundedList(req, res, advanceRepaymentList(companyId, advFilter));
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });

  app.delete(
    "/api/factory/employee-advances/:id",
    requireAuth,
    validateRequest(deleteEmployeeAdvanceInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const deleted = await deleteEmployeeAdvance({
          companyId,
          advanceId: parseInt(req.params.id),
          actor: sessionRetirementActor(req),
        });
        if (!deleted) return res.status(404).json({ message: "Advance not found" });
        res.json({ message: "Advance deleted" });
      } catch (err: unknown) {
        sendHttpError(res, err);
      }
    }
  );

  // ─── Employee Bonuses ─────────────────────────────────────────────────────────

  app.get("/api/factory/employee-bonuses", requireAuth, async (req: Request, res: Response) => {
    try {
      const companyId = resolveActiveCompanyId(req);
      if (!companyId) return sendNoCompanySelected(res);
      const { employeeId } = req.query as { employeeId?: string };
      const empFilter = employeeId ? sql`AND eb.employee_id = ${parseInt(employeeId)}` : sql``;
      await sendCompleteList(req, res, employeeBonusList(companyId, empFilter));
    } catch (err: unknown) {
      sendHttpError(res, err);
    }
  });
}
