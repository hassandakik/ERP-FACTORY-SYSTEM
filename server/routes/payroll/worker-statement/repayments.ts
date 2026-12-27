/**
 * workerStatementRoutes: WorkerRepaymentDelete endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, Request, Response } from "express";
import { parseId, parseOptionalId } from "../../../lib/parseId";
import { HttpError, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { z } from "zod";
import { identityOnlyBody, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { eq, and, like, or, sql } from "drizzle-orm";
import { factoryWorkers, factoryWorkerAdvances, factoryAdvanceRepayments, vouchers } from "@shared/schema";
import { logAudit } from "../../../services/helpers/auditHelpers";

import { getFactoryCompanyId, writeDaybookEntry } from "./_helpers";
import { toMoney } from "../../../lib/money";
import {
  retireVouchersTx,
  sessionRetirementActor,
} from "../../../services/accounting/voucher-retirement/voucherRetirement";
import { getSessionUserId } from "../../../lib/requestContext";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

// The handler reads an optional ?companyId and parses the id itself.
const deleteRepaymentInput = {
  params: z.strictObject({ id: stringParam }),
  query: z.strictObject({ companyId: z.string().optional() }),
  body: identityOnlyBody,
} satisfies RequestSchemas;

export function registerWorkerRepaymentDeleteRoutes(app: Express) {
  app.delete(
    "/api/factory/advance-repayments/:id",
    requireAuth,
    validateRequest(deleteRepaymentInput),
    async (req: Request, res: Response) => {
      try {
        const currentRole = req.session.currentRole;
        if (!hasRolePermission(currentRole, "company.privileged")) {
          return res.status(403).json({ message: "Only Admin or Owner can delete repayments" });
        }
        const companyId = req.query.companyId ? parseOptionalId(req.query.companyId) : getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const repaymentId = parseId(req.params.id);
        if (repaymentId === null) return res.status(400).json({ message: "Invalid id" });

        // Wave 7: the repayment, its receipt voucher (RECEIPT-REPAY-{id}-* or
        // REPAY-SAL-{id}-*, Dr cash / Cr Factory Worker Advances), the restored
        // advance balance, the daybook row and the audit row commit together.
        // Before, the voucher was left behind, so the advance account kept a
        // credit the repayment no longer had.
        const result = await db.transaction(async (tx) => {
          const [repayment] = await tx
            .delete(factoryAdvanceRepayments)
            .where(and(eq(factoryAdvanceRepayments.id, repaymentId), eq(factoryAdvanceRepayments.companyId, companyId)))
            .returning();
          if (!repayment) throw new HttpError(404, "Repayment not found");

          const repayAmt = toMoney(repayment.amount);
          const [advance] = await tx
            .update(factoryWorkerAdvances)
            .set({
              remainingBalance: sql`${factoryWorkerAdvances.remainingBalance} + ${repayment.amount}::numeric`,
              fullyPaid: false,
            })
            .where(
              and(eq(factoryWorkerAdvances.id, repayment.advanceId), eq(factoryWorkerAdvances.companyId, companyId))
            )
            .returning({ remainingBalance: factoryWorkerAdvances.remainingBalance });
          const [worker] = await tx
            .select({ fullName: factoryWorkers.fullName })
            .from(factoryWorkers)
            .where(and(eq(factoryWorkers.id, repayment.workerId), eq(factoryWorkers.companyId, companyId)));

          const receiptVouchers = await tx
            .select({ id: vouchers.id })
            .from(vouchers)
            .where(
              and(
                eq(vouchers.companyId, companyId),
                or(
                  like(vouchers.voucherNumber, `RECEIPT-REPAY-${repaymentId}-%`),
                  like(vouchers.voucherNumber, `REPAY-SAL-${repaymentId}-%`)
                )
              )
            );
          const voucherIds = receiptVouchers.map((v) => v.id);
          if (voucherIds.length > 0) {
            // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
            await retireVouchersTx(tx, {
              companyId,
              voucherIds,
              reason: "advance-repayment-delete",
              actor: sessionRetirementActor(req),
            });
          }

          await writeDaybookEntry(tx, {
            companyId,
            txDate: getClientDate(req),
            txType: "ADVANCE_REPAYMENT_DELETED",
            referenceId: repaymentId,
            referenceTable: "factory_advance_repayments",
            description: `Repayment deleted for ${worker?.fullName || "Worker"}: $${repayAmt.toFixed(2)} (advance #${repayment.advanceId})`,
            amountCurrency: repayAmt.toNumber(),
            currencyCode: "USD",
            amountUsd: repayAmt.toNumber(),
            createdBy: req.session.userId ?? undefined,
          });
          await logAudit(
            {
              userId: getSessionUserId(req),
              username: req.session.username || getSessionUserId(req),
              companyId,
              action: "delete",
              tableName: "factory_advance_repayments",
              recordId: repaymentId,
              recordIdentifier: `Repayment #${repaymentId} (advance #${repayment.advanceId})`,
              changes: {
                amount: { old: repayment.amount, new: null },
                vouchersRemoved: { old: voucherIds.join(", ") || null, new: null },
              },
            },
            tx
          );
          return { restoredBalance: advance.remainingBalance, vouchersRemoved: voucherIds.length };
        });

        res.json({
          message: "Repayment deleted",
          ...result,
        });
      } catch (error: unknown) {
        logger.error("Error deleting repayment:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}
