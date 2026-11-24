/**
 * factoryPayrollRoutes: FactoryPayrollUpdate endpoints.
 */
import type { Database } from "../../db";
import type { Express, Request, Response, RequestHandler } from "express";
import { validateRequest } from "../../lib/validateRequest";
import { updateFactoryPayrollInput } from "./factoryPayrollWriteSchemas";
import { logAudit } from "../helpers/auditHelpers";
import { errorStatus, getErrorMessage, HttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { getClientDate } from "../../lib/dateUtils";
import { eq, and } from "drizzle-orm";
import { findOrCreateLedger, rebuildPayrollGenVoucher } from "../payroll/_payrollAccountingHelper";
import {
  FACTORY_PAYROLL_PAYMENT_ACCOUNT_REQUIRED,
  postFactoryPayrollPaymentVoucherTx,
  removeFactoryPayrollPaymentVouchersTx,
  resolveFactoryPayrollPaymentAccountTx,
} from "../../services/payroll/factoryPayrollPaymentVoucher";
import { factoryPayrolls, factoryDaybookEntries, factoryWorkers } from "@shared/schema";
import { writeDaybookEntry } from "./_helpers";
import type Decimal from "decimal.js";
import { parseMoneyInput, toMoney } from "../../lib/money";
import { loadFactoryPayrollForUpdate } from "./loadFactoryPayrollForUpdate";
import { resolveFactoryPayrollProductionBonus } from "./resolveFactoryPayrollProductionBonus";
import { computeFactoryPayrollUpdate } from "./computeFactoryPayrollUpdate";
import { registerFactoryPayrollUndoRoutes } from "./registerFactoryPayrollUndoRoutes";

export function registerFactoryPayrollUpdateRoutes(app: Express, requireAuth: RequestHandler, db: Database) {
  app.patch(
    "/api/factory/payroll/:id",
    requireAuth,
    validateRequest(updateFactoryPayrollInput),
    async (req: Request, res: Response) => {
      try {
        const factoryPayrollForUpdateResult = await loadFactoryPayrollForUpdate(req, res, db);
        if (factoryPayrollForUpdateResult.done) return factoryPayrollForUpdateResult.value;
        const {
          id,
          companyId,
          bonuses,
          otherBonuses,
          deductions,
          advances,
          overtimeHours,
          overtimePay,
          notes,
          status,
          paymentSource,
          paymentDate,
          paymentReference,
          effectiveDate,
          cashAccountId,
          current,
        } = factoryPayrollForUpdateResult;

        const factoryPayrollProductionBonusResult = await resolveFactoryPayrollProductionBonus({ id, status }, db, res);
        if (factoryPayrollProductionBonusResult.done) return factoryPayrollProductionBonusResult.value;
        const { productionTotals, approvedProductionBonus, approvedBonusExact } = factoryPayrollProductionBonusResult;
        let updatedBonuses: Decimal | null;
        if (otherBonuses !== undefined) {
          const parsedOther = parseMoneyInput(otherBonuses);
          if (!parsedOther || parsedOther.lessThan(0)) {
            return res.status(400).json({ message: "Other bonus must be 0 or more" });
          }
          updatedBonuses = approvedBonusExact.plus(parsedOther);
        } else if (bonuses !== undefined) {
          const parsedTotal = parseMoneyInput(bonuses);
          if (!parsedTotal || parsedTotal.lessThan(approvedBonusExact.minus(0.001))) {
            return res.status(400).json({
              message: `Total bonuses cannot be lower than the approved production bonus ($${approvedProductionBonus.toFixed(2)}).`,
            });
          }
          updatedBonuses = parsedTotal;
        } else {
          updatedBonuses = toMoney(current.bonuses);
        }

        const factoryPayrollUpdateResult = computeFactoryPayrollUpdate(
          { current, deductions, advances, overtimeHours, overtimePay, notes, status, approvedBonusExact },
          updatedBonuses,
          res
        );
        if (factoryPayrollUpdateResult.done) return factoryPayrollUpdateResult.value;
        const { updatedDeductions, netSalaryExact, netSalary, otherBonusExact, updateData } =
          factoryPayrollUpdateResult;

        const financialChanged =
          bonuses !== undefined ||
          otherBonuses !== undefined ||
          deductions !== undefined ||
          advances !== undefined ||
          overtimePay !== undefined;
        const statusChanged = status !== undefined && status !== current.status;
        const markingPaid = statusChanged && status === "PAID";
        const unmarkingPaid = statusChanged && current.status === "PAID";
        const netChanged = !netSalaryExact.equals(toMoney(current.netSalary));

        // A paid payroll's amounts are what its payment voucher paid; changing them
        // would leave the payment and the payable apart.
        if (current.status === "PAID" && !unmarkingPaid && netChanged) {
          return res.status(409).json({
            message: "This payroll is paid. Un-mark the payment before changing its amounts.",
          });
        }
        // Owner decision (wave 7): marking PAID posts the payment voucher, so the
        // paying cash or bank account is required.
        if (markingPaid && (cashAccountId === undefined || cashAccountId === null || cashAccountId === "")) {
          return res.status(400).json({ message: FACTORY_PAYROLL_PAYMENT_ACCOUNT_REQUIRED });
        }
        const payableAccount = markingPaid
          ? await findOrCreateLedger(current.companyId, "Payroll Payable", "Liability")
          : null;

        // Wave 7: the payroll row, its accrual (PAYROLL-GEN), the payment voucher
        // (posted on PAID, removed on un-mark), the daybook rows and the audit row
        // commit together.
        const updated = await db.transaction(async (tx) => {
          const [locked] = await tx
            .select({ status: factoryPayrolls.status })
            .from(factoryPayrolls)
            .where(and(eq(factoryPayrolls.id, id), eq(factoryPayrolls.companyId, companyId)))
            .for("update");
          if (!locked) throw new HttpError(404, "Payroll record not found");
          if (locked.status !== current.status) {
            throw new HttpError(409, "Payroll changed concurrently. Reload and try again.");
          }

          const entryDate = status === "PAID" && paymentDate ? paymentDate : getClientDate(req);
          let paidCashAccountId: number | null = null;
          if (markingPaid) {
            paidCashAccountId = await resolveFactoryPayrollPaymentAccountTx(
              tx,
              current.companyId,
              cashAccountId,
              payableAccount!.id
            );
            updateData.paidAt = new Date(entryDate);
            updateData.cashAccountId = paidCashAccountId;
          }
          if (unmarkingPaid) {
            updateData.paidAt = null;
            updateData.cashAccountId = null;
          }

          const [row] = await tx
            .update(factoryPayrolls)
            .set(updateData)
            .where(and(eq(factoryPayrolls.id, id), eq(factoryPayrolls.companyId, companyId)))
            .returning();

          if (financialChanged) {
            await rebuildPayrollGenVoucher(tx, current.companyId, current.periodStart, current.periodEnd);
          }

          if (unmarkingPaid) {
            await removeFactoryPayrollPaymentVouchersTx(tx, current.companyId, id);
            await tx
              .delete(factoryDaybookEntries)
              .where(
                and(
                  eq(factoryDaybookEntries.companyId, current.companyId),
                  eq(factoryDaybookEntries.referenceId, id),
                  eq(factoryDaybookEntries.referenceTable, "factory_payrolls"),
                  eq(factoryDaybookEntries.txType, "PAYROLL_PAYMENT")
                )
              );
          }

          if (statusChanged) {
            if (status === "PAID") {
              const [worker] = await tx
                .select({ fullName: factoryWorkers.fullName })
                .from(factoryWorkers)
                .where(eq(factoryWorkers.id, current.workerId));
              await postFactoryPayrollPaymentVoucherTx(tx, {
                companyId: current.companyId,
                payrollId: id,
                workerName: worker?.fullName?.trim() || `Worker #${current.workerId}`,
                periodStart: current.periodStart,
                periodEnd: current.periodEnd,
                netSalary: netSalaryExact,
                payableAccountId: payableAccount!.id,
                cashAccountId: paidCashAccountId!,
                paymentDate: entryDate,
              });
              const source = paymentSource || "Cash";
              const ref = paymentReference ? ` | Ref: ${paymentReference}` : "";
              await writeDaybookEntry(tx, {
                companyId: current.companyId,
                txDate: entryDate,
                txType: "PAYROLL_PAYMENT",
                referenceId: id,
                referenceTable: "factory_payrolls",
                description: `Payroll payment via ${source}${ref} — Payroll #${id}`,
                amountCurrency: netSalary,
                amountUsd: netSalary,
                metaJson: JSON.stringify({
                  paymentSource: source,
                  paymentReference: paymentReference || null,
                  cashAccountId: paidCashAccountId,
                }),
                effectiveDate: (effectiveDate as string) || null,
              });
            } else {
              await writeDaybookEntry(tx, {
                companyId: current.companyId,
                txDate: entryDate,
                txType: "PAYROLL_STATUS_CHANGE",
                referenceId: id,
                referenceTable: "factory_payrolls",
                description: `Payroll #${id} status changed from ${current.status} to ${status}`,
                amountCurrency: netSalary,
                amountUsd: netSalary,
              });
            }
          }

          await logAudit(
            {
              userId: req.session.userId!,
              username: req.session.username || req.session.userId!,
              companyId: current.companyId,
              action: "update",
              tableName: "factory_payrolls",
              recordId: id,
              recordIdentifier: `Payroll #${id} (Worker #${current.workerId})`,
              changes: {
                ...(bonuses !== undefined || otherBonuses !== undefined
                  ? {
                      bonuses: { old: current.bonuses ?? null, new: updatedBonuses.toFixed(2) },
                      productionBonus: { old: null, new: approvedBonusExact.toFixed(2) },
                      otherBonus: { old: null, new: otherBonusExact.toFixed(2) },
                    }
                  : {}),
                ...(deductions !== undefined
                  ? { deductions: { old: current.deductions ?? null, new: updatedDeductions.toFixed(2) } }
                  : {}),
                ...(statusChanged ? { status: { old: current.status, new: status } } : {}),
                ...(markingPaid || unmarkingPaid
                  ? { cashAccountId: { old: current.cashAccountId ?? null, new: paidCashAccountId } }
                  : {}),
                ...(notes !== undefined ? { notes: { old: current.notes ?? null, new: notes } } : {}),
              },
            },
            tx
          );
          return row;
        });

        res.json({
          ...updated,
          productionBonus: approvedBonusExact.toFixed(2),
          pendingProductionBonus: productionTotals.pending.toFixed(2),
          otherBonuses: otherBonusExact.toFixed(2),
        });
      } catch (error: unknown) {
        const httpStatus = error instanceof HttpError ? error.statusCode : errorStatus(error);
        if (httpStatus >= 500) logger.error("Error updating payroll", { error });
        res.status(httpStatus).json({ message: getErrorMessage(error) });
      }
    }
  );

  return registerFactoryPayrollUndoRoutes(app, requireAuth, db);
}
