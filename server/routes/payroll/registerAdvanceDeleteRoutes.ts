// Extracted from ./advanceManagementRoutes.ts to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { parseOptionalId } from "../../lib/parseId";
import { HttpError, sendHttpError } from "../../lib/httpHandlers";
import { logAudit } from "../../services/helpers/auditHelpers";
import { retireVouchersForRequestTx } from "../../services/accounting/voucher-retirement/voucherRetirement";
import { logger } from "../../lib/logger";
import { getClientDate } from "../../lib/dateUtils";
import type { Express, Request, Response } from "express";
import { db } from "../../db";
import { requireAuth } from "../../auth";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  factoryAdvanceRepayments,
  factoryDaybookEntries,
  factoryPayrolls,
  factoryWorkerAdvances,
  factoryWorkers,
  vouchers,
} from "@shared/schema";
import { toMoney } from "../../lib/money";
import { getFactoryCompanyId, writeDaybookEntry } from "./advanceRouteHelpers";
import { z } from "zod";
import { emptyBody, idParams, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { registerAdvanceReconcileRoutes } from "./registerAdvanceReconcileRoutes";
import { getSessionUserId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

const deleteAdvanceInput = {
  params: idParams,
  // Read before the session company (no client sends it).
  query: z.strictObject({ companyId: z.string().optional() }),
  body: emptyBody,
} satisfies RequestSchemas;

export const ADVANCE_HAS_REPAYMENTS_MESSAGE =
  "This advance has repayments. Reverse the repayments first, then delete the advance.";

export const ADVANCE_HAS_PAYROLL_RECOVERY_MESSAGE =
  "This advance has been settled against historical payroll deductions. Correct the affected payroll before deleting the advance.";

export function registerAdvanceDeleteRoutes(app: Express) {
  registerAdvanceReconcileRoutes(app);

  // DELETE /api/factory/advances/:id - Delete advance (admin/owner only)
  app.delete(
    "/api/factory/advances/:id",
    requireAuth,
    validateRequest(deleteAdvanceInput),
    async (req: Request, res: Response) => {
      try {
        const currentRole = req.session.currentRole;
        if (!hasRolePermission(currentRole, "company.privileged")) {
          return res.status(403).json({ message: "Only Admin or Owner can delete advances" });
        }
        const companyId = req.query.companyId ? parseOptionalId(req.query.companyId) : getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const id = validatedInput(req, deleteAdvanceInput).params.id;

        const [advance] = await db
          .select()
          .from(factoryWorkerAdvances)
          .where(and(eq(factoryWorkerAdvances.id, id), eq(factoryWorkerAdvances.companyId, companyId)));
        if (!advance) return res.status(404).json({ message: "Advance not found" });

        const [worker] = await db
          .select({ fullName: factoryWorkers.fullName })
          .from(factoryWorkers)
          .where(eq(factoryWorkers.id, advance.workerId));

        const today = getClientDate(req);

        // Owner decision (wave 7): an advance with a live repayment is not deleted
        // (its repayment vouchers would be left behind); the repayments are
        // reversed first. An advance with none goes with its PAYMENT-ADV voucher,
        // its daybook rows and an audit row, in one transaction.
        await db.transaction(async (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => {
          const [locked] = await tx
            .select({
              id: factoryWorkerAdvances.id,
              amount: factoryWorkerAdvances.amount,
              remainingBalance: factoryWorkerAdvances.remainingBalance,
              fullyPaid: factoryWorkerAdvances.fullyPaid,
              repaymentType: factoryWorkerAdvances.repaymentType,
              workerId: factoryWorkerAdvances.workerId,
            })
            .from(factoryWorkerAdvances)
            .where(and(eq(factoryWorkerAdvances.id, id), eq(factoryWorkerAdvances.companyId, companyId)))
            .for("update");
          if (!locked) throw new HttpError(404, "Advance not found");

          const repayments = await tx
            .select({ id: factoryAdvanceRepayments.id })
            .from(factoryAdvanceRepayments)
            .where(eq(factoryAdvanceRepayments.advanceId, id));
          if (repayments.length > 0) {
            throw new HttpError(409, ADVANCE_HAS_REPAYMENTS_MESSAGE);
          }

          // Prior to deleting a settled salary-deduction advance, check paid
          // payrolls. Payroll recovery isn't represented by a repayment row:
          // deleting the original payment voucher would otherwise leave behind
          // an orphan credit to Factory Worker Advances (observed in production).
          // Worker-level deductions are not linked to an individual advance,
          // so conservatively block an ambiguous historical deletion.
          if (
            locked.repaymentType === "salary_deduction" &&
            (locked.fullyPaid || toMoney(locked.remainingBalance).lt(toMoney(locked.amount)))
          ) {
            const [historicalPayroll] = await tx
              .select({ id: factoryPayrolls.id })
              .from(factoryPayrolls)
              .where(
                and(
                  eq(factoryPayrolls.companyId, companyId),
                  eq(factoryPayrolls.workerId, locked.workerId),
                  inArray(factoryPayrolls.status, ["APPROVED", "PAID"]),
                  sql`CAST(${factoryPayrolls.advances} AS NUMERIC) > 0`
                )
              )
              .limit(1);
            if (historicalPayroll) {
              throw new HttpError(409, ADVANCE_HAS_PAYROLL_RECOVERY_MESSAGE);
            }
          }

          // Delete the advance payment voucher (PAYMENT-ADV-{id}-*) and its entries.
          // These were created when the advance was given with a cash account:
          //   DR Factory Worker Advances / CR Cash.
          const advanceVouchers = await tx
            .select({ id: vouchers.id })
            .from(vouchers)
            .where(
              and(eq(vouchers.companyId, companyId), sql`${vouchers.voucherNumber} LIKE ${"PAYMENT-ADV-" + id + "-%"}`)
            );
          if (advanceVouchers.length > 0) {
            const vIds = advanceVouchers.map((v) => v.id);
            // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
            await retireVouchersForRequestTx(tx, req, companyId, vIds, "advance-delete-or-reverse");
          }

          await tx
            .delete(factoryWorkerAdvances)
            .where(and(eq(factoryWorkerAdvances.id, id), eq(factoryWorkerAdvances.companyId, companyId)));

          // Remove the original ADVANCE_GIVEN daybook row(s) so they no longer
          // appear in the daybook after deletion (prevents duplicates when a new
          // advance is created for the same worker afterwards).
          await tx
            .delete(factoryDaybookEntries)
            .where(
              and(
                eq(factoryDaybookEntries.companyId, companyId),
                eq(factoryDaybookEntries.referenceTable, "factory_worker_advances"),
                eq(factoryDaybookEntries.referenceId, id)
              )
            );

          const voucherNote = advanceVouchers.length > 0 ? "; voucher reversed" : "";
          await writeDaybookEntry(tx, {
            companyId,
            txDate: today,
            txType: "ADVANCE_DELETED",
            referenceId: id,
            referenceTable: "factory_worker_advances",
            description: `Advance deleted for ${worker?.fullName || "Unknown"}: $${toMoney(advance.amount).toFixed(2)}${voucherNote}`,
            createdBy: req.session.userId ?? undefined,
          });
          await logAudit(
            {
              userId: getSessionUserId(req),
              username: req.session.username || getSessionUserId(req),
              companyId,
              action: "delete",
              tableName: "factory_worker_advances",
              recordId: id,
              recordIdentifier: `Advance #${id} (${worker?.fullName || `Worker #${advance.workerId}`})`,
              changes: {
                amount: { old: advance.amount, new: null },
                remainingBalance: { old: advance.remainingBalance, new: null },
                vouchersRemoved: { old: advanceVouchers.map((v) => v.id).join(", ") || null, new: null },
              },
            },
            tx
          );
        });

        res.json({ message: "Advance deleted" });
      } catch (error: unknown) {
        if (error instanceof HttpError && error.message === ADVANCE_HAS_REPAYMENTS_MESSAGE) {
          return res.status(409).json({ message: error.message, code: "ADVANCE_HAS_REPAYMENTS" });
        }
        if (error instanceof HttpError && error.message === ADVANCE_HAS_PAYROLL_RECOVERY_MESSAGE) {
          return res.status(409).json({ message: error.message, code: "ADVANCE_HAS_PAYROLL_RECOVERY" });
        }
        if (!(error instanceof HttpError)) logger.error("Error deleting advance:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
