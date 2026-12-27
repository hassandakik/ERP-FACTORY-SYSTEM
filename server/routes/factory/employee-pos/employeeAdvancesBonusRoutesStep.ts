// Extracted from ./employeeAdvancesBonusRoutes.ts: a stage of employeeAdvancesBonusRoutes.
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { getClientDate } from "../../../lib/dateUtils";
import { sendHttpError } from "../../../lib/httpHandlers";
import type { Request, Response, Express } from "express";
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
import { validateRequest } from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { sendBoundedList, sendCompleteList } from "../../../lib/sqlListPage";
import {
  employeeAdvanceList,
  createEmployeeAdvanceInput,
  optionalId,
  repayEmployeeAdvanceInput,
  advanceRepaymentList,
  deleteEmployeeAdvanceInput,
  employeeBonusList,
} from "../../../services/factory/employee-pos/employeeAdvancesBonusStep";

function repaymentDateOrToday(req: Request, value: unknown): string {
  return typeof value === "string" && value ? value : getClientDate(req);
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
