// Extracted from ./salaryAdvanceRoutes.ts
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import type { Express } from "express";
import { and, eq, sql } from "drizzle-orm";
import { requireAuth, requireNonPOS } from "../../auth";
import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { HttpError } from "../../lib/httpError";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { createSalaryAdvanceInput, reassignAdvanceWorkerInput } from "./salaryAdvanceRoutesSchemas";
import {
  employees,
  insertSalaryAdvanceSchema,
  salaryAdvanceDeductions,
  salaryAdvances,
  vouchers,
} from "@shared/schema";
import { toMoney } from "../../lib/money";
import { writeAuditEvent } from "../../services/audit";
import { applyEmployeeBalanceDeltasTx } from "../../services/accounting/employeeBalancePosting";
import {
  assertVoucherEditableTx,
  companyClosedThroughTx,
  recordVoucherEditAuditTx,
  sendVoucherCorrectionRefusal,
} from "../../services/accounting/voucherCorrection";

import {
  erpRequestSourceId,
  sessionPostingActor,
} from "../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import { isPrivilegedRole } from "../../lib/privilegedRoles";
import { updateVoucherLineTx } from "../../services/accounting/voucher-entry-writes/voucherEntryWrites";
import { createSalaryAdvance } from "../../services/employees/createSalaryAdvance";

export function registerSalaryAdvanceWriteRoutes(app: Express) {
  // Reassign an incorrectly attributed worker advance. An advance with any
  // repayments cannot be moved: the original worker's payroll history must
  // be corrected first. The voucher's employee subledger is moved atomically.
  app.patch(
    "/api/salary-advances/:id/worker",
    requireAuth,
    requireNonPOS,
    validateRequest(reassignAdvanceWorkerInput),
    async (req, res) => {
      try {
        if (!isPrivilegedRole(req.session.currentRole ?? "")) {
          return res.status(403).json({ message: "Only Admin, Owner or Developer can reassign advances" });
        }
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const { params, body } = validatedInput(req, reassignAdvanceWorkerInput);
        const advanceId = params.id;
        const newEmployeeId = body.employeeId;

        const updated = await db.transaction(async (tx) => {
          // Serializes concurrent worker corrections, and keeps the advance and
          // its linked employee ledger posting in the same database transaction.
          await tx.execute(sql`SELECT id FROM salary_advances
          WHERE id = ${advanceId} AND company_id = ${companyId} FOR UPDATE`);
          const [advance] = await tx
            .select()
            .from(salaryAdvances)
            .where(and(eq(salaryAdvances.id, advanceId), eq(salaryAdvances.companyId, companyId)));
          if (!advance) throw new HttpError(404, "Salary advance not found");
          const [newWorker] = await tx
            .select()
            .from(employees)
            .where(
              and(
                eq(employees.id, newEmployeeId),
                eq(employees.companyId, companyId),
                eq(employees.employeeType, "Worker")
              )
            );
          if (!newWorker) throw new HttpError(400, "Worker not found in the current company");
          if (advance.employeeId === newEmployeeId) return advance;
          const [deduction] = await tx
            .select({ id: salaryAdvanceDeductions.id })
            .from(salaryAdvanceDeductions)
            .where(eq(salaryAdvanceDeductions.salaryAdvanceId, advanceId))
            .limit(1);
          const matchesDeductionAdvanceFullyPaid = () =>
            deduction || advance.fullyPaid || !toMoney(advance.amount).eq(toMoney(advance.remainingBalance));
          if (matchesDeductionAdvanceFullyPaid()) {
            throw new HttpError(
              409,
              "This advance has already been repaid or deducted. Reverse the repayment or payroll deduction before changing its worker."
            );
          }
          const closedThrough = await companyClosedThroughTx(tx, companyId);
          const matchesClosedThroughAdvance = () => closedThrough && advance.advanceDate <= closedThrough;
          if (matchesClosedThroughAdvance()) {
            throw new HttpError(409, "This advance is in a closed accounting period and cannot be reassigned.");
          }

          const [previousWorker] = await tx
            .select()
            .from(employees)
            .where(and(eq(employees.id, advance.employeeId), eq(employees.companyId, companyId)));
          if (!previousWorker) throw new HttpError(409, "Original worker could not be found");

          if (advance.voucherId) {
            const { before, voucher } = await assertVoucherEditableTx(tx, advance.voucherId, { companyId });
            if (voucher.optional) {
              throw new HttpError(409, "The linked voucher is optional; review it before reassigning this advance.");
            }
            const employeeEntries = before.entries.filter((entry) => entry.employeeId !== null);
            const [debitEntry] = employeeEntries;
            const employeeDebitEntry = () =>
              employeeEntries.length !== 1 ||
              !debitEntry ||
              debitEntry.employeeId !== advance.employeeId ||
              !toMoney(debitEntry.debitAmount).eq(toMoney(advance.amount)) ||
              !toMoney(debitEntry.creditAmount).isZero();
            if (employeeDebitEntry()) {
              throw new HttpError(
                409,
                "The linked voucher does not match this worker advance. Review the voucher before reassigning it."
              );
            }

            // Mirrors what the central voucher posting engine did for the
            // employee balance fields without altering amounts, cash or totals.
            await applyEmployeeBalanceDeltasTx({
              tx,
              companyId,
              entries: [debitEntry],
              direction: "reverse",
            });
            await updateVoucherLineTx(tx, { id: debitEntry.id, voucherId: voucher.id }, { employeeId: newEmployeeId });
            await applyEmployeeBalanceDeltasTx({
              tx,
              companyId,
              entries: [{ ...debitEntry, employeeId: newEmployeeId }],
              direction: "apply",
            });

            const oldName = `${previousWorker.firstName} ${previousWorker.lastName ?? ""}`.trim();
            const newName = `${newWorker.firstName} ${newWorker.lastName ?? ""}`.trim();
            if (voucher.description === `Salary advance for ${oldName}`) {
              await tx
                .update(vouchers)
                .set({ description: `Salary advance for ${newName}` })
                .where(eq(vouchers.id, voucher.id));
            }
            await recordVoucherEditAuditTx(tx, {
              voucherId: voucher.id,
              before,
              actor: { userId: req.session.userId, username: req.session.username, companyId },
              reason: `Correct salary advance #${advanceId} worker assignment: ${oldName} -> ${newName}`,
              extra: {
                salaryAdvanceId: { new: advanceId },
                reassignedEmployeeId: { old: advance.employeeId, new: newEmployeeId },
              },
            });
          }
          const [result] = await tx
            .update(salaryAdvances)
            .set({ employeeId: newEmployeeId })
            .where(and(eq(salaryAdvances.id, advanceId), eq(salaryAdvances.companyId, companyId)))
            .returning();
          const buildWriteAuditEventInput = (): Parameters<typeof writeAuditEvent>[0] => ({
            userId: req.session.userId ?? "unknown",
            username: req.session.username || "unknown",
            companyId,
            action: "update",
            tableName: "salary_advances",
            recordId: advanceId,
            recordIdentifier: String(advanceId),
            changes: {
              employeeId: { old: advance.employeeId, new: newEmployeeId },
              salaryAdvance: { old: advance, new: result },
            },
            reason: "Correct worker assigned to salary advance",
          });
          await writeAuditEvent(buildWriteAuditEventInput(), tx);
          return result;
        });

        res.json(updated);
      } catch (error: unknown) {
        if (sendVoucherCorrectionRefusal(res, error)) return;
        res.status(error instanceof HttpError ? error.statusCode : 500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.post(
    "/api/salary-advances",
    requireAuth,
    requireNonPOS,
    validateRequest(createSalaryAdvanceInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);

        const parsed = insertSalaryAdvanceSchema.parse({
          ...req.body,
          companyId,
          remainingBalance: req.body.amount,
          isOpeningBalance: req.body.isOpeningBalance || false,
        });
        const [employee] = await db.select().from(employees).where(eq(employees.id, parsed.employeeId)).limit(1);
        if (!employee) return res.status(404).json({ message: "Employee not found" });
        if (employee.companyId !== companyId) {
          return res.status(403).json({ message: "Employee belongs to a different company" });
        }

        let cashAccountId: number | null = null;
        if (!parsed.isOpeningBalance) {
          cashAccountId = req.body.cashAccountId || req.session.cashAccountId || null;
          if (!cashAccountId) return res.status(400).json({ message: "Cash account is required" });
        }

        // Wave 12: the voucher, its lines and the advance row are written in one
        // transaction and audited in it; any failure leaves nothing behind (they
        // used to autocommit one by one).
        const advance = await createSalaryAdvance({
          cashAccountId,
          companyId,
          parsed,
          employee,
          requestSourceId: erpRequestSourceId(req),
          postingActor: sessionPostingActor(req, "Salary advance"),
          sessionUserId: req.session.userId,
          sessionUsername: req.session.username,
        });
        res.status(201).json(advance);
      } catch (error: unknown) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
