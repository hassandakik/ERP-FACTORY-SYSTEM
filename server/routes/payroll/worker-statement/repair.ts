/**
 * workerStatementRoutes: OrphanedVoucherRepair endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { eq, and, isNull, sql, type SQL } from "drizzle-orm";
import { factoryPayrolls, factoryWorkerAdvances, factoryAdvanceRepayments, vouchers } from "@shared/schema";

import { getFactoryCompanyId } from "./_helpers";
import {
  retireVouchersTx,
  sessionRetirementActor,
} from "../../../services/accounting/voucher-retirement/voucherRetirement";
import { isPrivilegedRole } from "../../../lib/privilegedRoles";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

// The client sends {}; the handler also reads an optional body companyId.
const repairOrphanedVouchersInput = {
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ companyId: z.union([z.number(), z.string()]).optional() })]),
} satisfies RequestSchemas;

/**
 * The company's live vouchers matching a number pattern. A retired voucher keeps its
 * number prefix, so without the deleted_at filter every later run re-counted it as deleted.
 */
function liveCompanyVouchers(companyId: number, numberMatches: SQL) {
  return and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), numberMatches);
}

export function registerOrphanedVoucherRepairRoutes(app: Express) {
  // POST /api/factory/repair-orphaned-vouchers
  // Finds and deletes vouchers that were created for payroll/advance events that have
  // since been undone or deleted, leaving stale ledger entries (wrong cash balance etc).
  app.post(
    "/api/factory/repair-orphaned-vouchers",
    requireAuth,
    validateRequest(repairOrphanedVouchersInput),
    async (req: Request, res: Response) => {
      try {
        const currentRole = req.session.currentRole;
        if (!isPrivilegedRole(currentRole ?? "")) {
          return res.status(403).json({ message: "Only Admin, Owner, or Developer can run ledger repair" });
        }
        const companyId = req.body.companyId || getFactoryCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        let deletedPayrollVouchers = 0;
        let deletedAdvanceVouchers = 0;

        await db.transaction(async (tx) => {
          // ── PAYMENT-PAY-{payrollId}-{ts} ────────────────────────────────────────
          // Should exist only when the referenced payroll is in PAID status.
          // If the payroll is DRAFT, APPROVED, or deleted → the voucher is orphaned.
          const payVouchers = await tx
            .select({ id: vouchers.id, voucherNumber: vouchers.voucherNumber })
            .from(vouchers)
            .where(liveCompanyVouchers(companyId, sql`${vouchers.voucherNumber} LIKE 'PAYMENT-PAY-%'`));

          const orphanedPayVoucherIds: number[] = [];
          const inspectPayVouchers = async () => {
            for (const v of payVouchers) {
              const parts = v.voucherNumber.split("-");
              const payrollId = parseInt(parts[2]);
              if (!payrollId || isNaN(payrollId)) {
                orphanedPayVoucherIds.push(v.id);
                continue;
              }
              const [payroll] = await tx
                .select({ status: factoryPayrolls.status })
                .from(factoryPayrolls)
                .where(and(eq(factoryPayrolls.id, payrollId), eq(factoryPayrolls.companyId, companyId)));
              if (!payroll || payroll.status !== "PAID") {
                orphanedPayVoucherIds.push(v.id);
              }
            }

            if (orphanedPayVoucherIds.length > 0) {
              // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
              await retireVouchersTx(tx, {
                companyId,
                voucherIds: orphanedPayVoucherIds,
                reason: "worker-statement-orphan-repair",
                actor: sessionRetirementActor(req),
              });
              deletedPayrollVouchers = orphanedPayVoucherIds.length;
            }
          };
          await inspectPayVouchers();

          // ── PAYMENT-ADV-{advanceId}-{ts} ────────────────────────────────────────
          // Should exist only when the referenced advance still exists in the table.
          // If the advance was deleted → the voucher is orphaned.
          const advVouchers = await tx
            .select({ id: vouchers.id, voucherNumber: vouchers.voucherNumber })
            .from(vouchers)
            .where(liveCompanyVouchers(companyId, sql`${vouchers.voucherNumber} LIKE 'PAYMENT-ADV-%'`));

          const collectOrphanedAdvances = async () => {
            const orphanedAdvVoucherIds: number[] = [];
            for (const v of advVouchers) {
              const parts = v.voucherNumber.split("-");
              const advanceId = parseInt(parts[2]);
              if (!advanceId || isNaN(advanceId)) {
                orphanedAdvVoucherIds.push(v.id);
                continue;
              }
              const [advance] = await tx
                .select({ id: factoryWorkerAdvances.id })
                .from(factoryWorkerAdvances)
                .where(and(eq(factoryWorkerAdvances.id, advanceId), eq(factoryWorkerAdvances.companyId, companyId)));
              if (!advance) {
                orphanedAdvVoucherIds.push(v.id);
              }
            }
            return orphanedAdvVoucherIds;
          };
          const orphanedAdvVoucherIds = await collectOrphanedAdvances();

          if (orphanedAdvVoucherIds.length > 0) {
            // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
            await retireVouchersTx(tx, {
              companyId,
              voucherIds: orphanedAdvVoucherIds,
              reason: "worker-statement-orphan-repair",
              actor: sessionRetirementActor(req),
            });
            deletedAdvanceVouchers = orphanedAdvVoucherIds.length;
          }

          // ── REPAY-SAL-{repaymentId}-{ts} and RECEIPT-REPAY-{repaymentId}-{ts} ──
          // Orphaned when the repayment record was deleted (e.g. via Reverse Advance)
          // but the voucher was not removed. Clean them up now.
          const repayVouchers = await tx
            .select({ id: vouchers.id, voucherNumber: vouchers.voucherNumber })
            .from(vouchers)
            .where(
              liveCompanyVouchers(
                companyId,
                sql`(${vouchers.voucherNumber} LIKE 'REPAY-SAL-%' OR ${vouchers.voucherNumber} LIKE 'RECEIPT-REPAY-%')`
              )
            );

          const orphanedRepayVoucherIds: number[] = [];
          for (const v of repayVouchers) {
            const m = v.voucherNumber.match(/^(?:REPAY-SAL|RECEIPT-REPAY)-(\d+)-/);
            if (!m) {
              orphanedRepayVoucherIds.push(v.id);
              continue;
            }
            const repaymentId = parseInt(m[1]);
            const [repayment] = await tx
              .select({ id: factoryAdvanceRepayments.id })
              .from(factoryAdvanceRepayments)
              .where(eq(factoryAdvanceRepayments.id, repaymentId));
            if (!repayment) {
              orphanedRepayVoucherIds.push(v.id);
            }
          }

          if (orphanedRepayVoucherIds.length > 0) {
            // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
            await retireVouchersTx(tx, {
              companyId,
              voucherIds: orphanedRepayVoucherIds,
              reason: "worker-statement-orphan-repair",
              actor: sessionRetirementActor(req),
            });
          }

          // ── PAYROLL-GEN-{ts} ────────────────────────────────────────────────
          // A PAYROLL-GEN voucher is orphaned when no factory_payrolls rows exist
          // for the same company + periodStart (voucherDate). This happens when all
          // payrolls in a batch are deleted/undone individually and the repair
          // utility is run afterward as a safety net.
          const genVouchers = await tx
            .select({ id: vouchers.id, voucherDate: vouchers.voucherDate, description: vouchers.description })
            .from(vouchers)
            .where(liveCompanyVouchers(companyId, sql`${vouchers.voucherNumber} LIKE 'PAYROLL-GEN-%'`));

          const orphanedGenVoucherIds: number[] = [];
          for (const v of genVouchers) {
            // Parse periodEnd from description: "Payroll expense: N workers (YYYY-MM-DD – YYYY-MM-DD)"
            const periodMatch = (v.description as string | null)?.match(
              /\((\d{4}-\d{2}-\d{2})\s*[–-]\s*(\d{4}-\d{2}-\d{2})\)/
            );
            const periodStart = v.voucherDate as string;
            const periodEnd = getPeriodEnd(periodMatch);

            const whereConditions = [
              eq(factoryPayrolls.companyId, companyId),
              eq(factoryPayrolls.periodStart, periodStart),
            ];
            if (periodEnd) whereConditions.push(eq(factoryPayrolls.periodEnd, periodEnd));

            const [payrollExists] = await tx
              .select({ id: factoryPayrolls.id })
              .from(factoryPayrolls)
              .where(and(...whereConditions))
              .limit(1);

            if (!payrollExists) {
              orphanedGenVoucherIds.push(v.id);
            }
          }

          if (orphanedGenVoucherIds.length > 0) {
            // Wave 16 (A): retired (soft delete with lines, audited here), not hard-deleted.
            await retireVouchersTx(tx, {
              companyId,
              voucherIds: orphanedGenVoucherIds,
              reason: "worker-statement-orphan-repair",
              actor: sessionRetirementActor(req),
            });
          }
        });

        res.json({
          message: "Ledger repair complete",
          deletedPayrollVouchers,
          deletedAdvanceVouchers,
          total: deletedPayrollVouchers + deletedAdvanceVouchers,
        });
      } catch (error: unknown) {
        logger.error("Repair orphaned vouchers error:", { error: error });
        sendHttpError(res, error);
      }
    }
  );
}

function getPeriodEnd(periodMatch: RegExpMatchArray | null | undefined) {
  return periodMatch ? periodMatch[2] : null;
}
