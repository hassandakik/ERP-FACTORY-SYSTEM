// Extracted from ./update.ts
import { resolveActiveCompanyId } from "../helpers/resolveActiveCompanyId";
import type { Database } from "../../db";
import type { Express, Request, Response, RequestHandler } from "express";
import { validateRequest } from "../../lib/validateRequest";
import { factoryPayrollActionInput } from "./factoryPayrollWriteSchemas";
import { logAudit } from "../../services/helpers/auditHelpers";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { parseId, parseOptionalId } from "../../lib/parseId";
import { checkFactoryAdmin } from "../factory/helpers/_helpers";
import { eq, and, sql } from "drizzle-orm";
import { rebuildPayrollGenVoucher } from "../../services/payroll/_payrollAccountingHelper";
import { removeFactoryPayrollPaymentVouchersTx } from "../../services/payroll/factoryPayrollPaymentVoucher";
import {
  factoryPayrolls,
  factoryDaybookEntries,
  factoryWorkerAdvances,
  factoryAdvanceRepayments,
} from "@shared/schema";
import { toMoney } from "../../lib/money";
import { getSessionUserId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export function registerFactoryPayrollUndoRoutes(app: Express, requireAuth: RequestHandler, db: Database) {
  app.post(
    "/api/factory/payroll/:id/undo",
    requireAuth,
    validateRequest(factoryPayrollActionInput),
    async (req: Request, res: Response) => {
      try {
        if (!checkFactoryAdmin(req, res)) return;
        const companyId = req.query.companyId ? parseOptionalId(req.query.companyId) : resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const id = parseId(req.params.id);
        if (id === null) return res.status(400).json({ message: "Invalid id" });
        const [existing] = await db
          .select()
          .from(factoryPayrolls)
          .where(and(eq(factoryPayrolls.id, id), eq(factoryPayrolls.companyId, companyId)));
        if (!existing) return res.status(404).json({ message: "Payroll record not found" });

        await db.transaction(async (tx) => {
          // Advance deductions belong to payroll generation, not payment. A paid
          // undo keeps the generated payroll as DRAFT, so its repayments must stay
          // applied. Restore them only when the generated payroll itself is removed.
          if (existing.status !== "PAID") {
            if (toMoney(existing.advances).greaterThan(0)) {
              const repayments = await tx
                .select()
                .from(factoryAdvanceRepayments)
                .where(
                  and(
                    eq(factoryAdvanceRepayments.companyId, companyId),
                    eq(factoryAdvanceRepayments.workerId, existing.workerId),
                    eq(factoryAdvanceRepayments.payrollId, id)
                  )
                );
              for (const repayment of repayments) {
                const [advance] = await tx
                  .select()
                  .from(factoryWorkerAdvances)
                  .where(eq(factoryWorkerAdvances.id, repayment.advanceId));
                if (!advance) continue;
                const restoredBalance = toMoney(advance.remainingBalance).plus(toMoney(repayment.amount));
                await tx
                  .update(factoryWorkerAdvances)
                  .set({ remainingBalance: restoredBalance.toFixed(2), fullyPaid: false })
                  .where(eq(factoryWorkerAdvances.id, advance.id));
              }
              await tx.delete(factoryAdvanceRepayments).where(eq(factoryAdvanceRepayments.payrollId, id));
            }
          }

          if (existing.status === "PAID") {
            // Payment reversal keeps the generated DRAFT. Remove payment/status
            // history but preserve the authoritative PAYROLL_GENERATED evidence.
            await tx
              .delete(factoryDaybookEntries)
              .where(
                and(
                  eq(factoryDaybookEntries.companyId, companyId),
                  eq(factoryDaybookEntries.referenceId, id),
                  eq(factoryDaybookEntries.referenceTable, "factory_payrolls"),
                  sql`${factoryDaybookEntries.txType} <> 'PAYROLL_GENERATED'`
                )
              );
          } else {
            await tx
              .delete(factoryDaybookEntries)
              .where(
                and(
                  eq(factoryDaybookEntries.companyId, companyId),
                  eq(factoryDaybookEntries.referenceId, id),
                  eq(factoryDaybookEntries.referenceTable, "factory_payrolls")
                )
              );
          }

          // Payment vouchers go with their posting identity (wave 7: the PATCH
          // mark-PAID voucher has one, which would otherwise block the delete).
          await removeFactoryPayrollPaymentVouchersTx(tx, companyId, id);

          // production-bonus allocation payroll_id is ON DELETE SET NULL. Decisions
          // survive a deleted draft and are reattached once if this period is regenerated.
          if (existing.status === "PAID") {
            await tx
              .update(factoryPayrolls)
              .set({
                // Payment reversal returns the generated run to an unpaid draft.
                // Clear the selected payment account together with paid/approval state.
                status: "DRAFT",
                paidAt: null,
                approvedAt: null,
                cashAccountId: null,
              })
              .where(eq(factoryPayrolls.id, id));
            await rebuildPayrollGenVoucher(tx, companyId, existing.periodStart, existing.periodEnd);
          } else {
            await rebuildPayrollGenVoucher(tx, companyId, existing.periodStart, existing.periodEnd, id);
            await tx.delete(factoryPayrolls).where(eq(factoryPayrolls.id, id));
          }

          await logAudit(
            {
              userId: getSessionUserId(req),
              username: req.session.username || getSessionUserId(req),
              companyId,
              action: existing.status === "PAID" ? "update" : "delete",
              tableName: "factory_payrolls",
              recordId: id,
              recordIdentifier: `Payroll #${id} (Worker #${existing.workerId})`,
              changes:
                existing.status === "PAID"
                  ? { status: { old: "PAID", new: "DRAFT" }, cashAccountId: { old: existing.cashAccountId, new: null } }
                  : { status: { old: existing.status, new: null }, netSalary: { old: existing.netSalary, new: null } },
            },
            tx
          );
        });

        res.json({ message: "Payroll undone successfully", previousStatus: existing.status });
      } catch (error: unknown) {
        logger.error("Error undoing payroll", { error });
        sendHttpError(res, error);
      }
    }
  );
}
