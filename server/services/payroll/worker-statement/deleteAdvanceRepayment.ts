import type { DbTransaction } from "../../../db";
import { db } from "../../../db";
import { factoryAdvanceRepayments, factoryWorkerAdvances, factoryWorkers, vouchers } from "@shared/schema";
import { and, eq, sql, or, like } from "drizzle-orm";
import { HttpError } from "../../../lib/httpHandlers";
import { toMoney } from "../../../lib/money";
import { retireVouchersTx } from "../../accounting/voucher-retirement/voucherRetirement";
import { writeDaybookEntry } from "../../../routes/payroll/worker-statement/_helpers";
import { logAudit } from "../../helpers/auditHelpers";
import type { VoucherRetirementActor } from "../../accounting/voucher-retirement/voucherRetirementHelpers";

interface DeleteAdvanceRepaymentInput {
  repaymentId: number;
  companyId: number;
  retirementActor: VoucherRetirementActor;
  clientDate: string;
  sessionUserId: string | undefined;
  userId: string;
  sessionUsername: string | undefined;
}

async function retireRepaymentVouchers(
  tx: DbTransaction,
  {
    companyId,
    repaymentId,
    retirementActor,
  }: { companyId: number; repaymentId: number; retirementActor: VoucherRetirementActor }
) {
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
      actor: retirementActor,
    });
  }
  return voucherIds;
}

export function deleteAdvanceRepayment({
  repaymentId,
  companyId,
  retirementActor,
  clientDate,
  sessionUserId,
  userId,
  sessionUsername,
}: DeleteAdvanceRepaymentInput) {
  return db.transaction(async (tx) => {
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
      .where(and(eq(factoryWorkerAdvances.id, repayment.advanceId), eq(factoryWorkerAdvances.companyId, companyId)))
      .returning({ remainingBalance: factoryWorkerAdvances.remainingBalance });
    const [worker] = await tx
      .select({ fullName: factoryWorkers.fullName })
      .from(factoryWorkers)
      .where(and(eq(factoryWorkers.id, repayment.workerId), eq(factoryWorkers.companyId, companyId)));
    const voucherIds = await retireRepaymentVouchers(tx, { companyId, repaymentId, retirementActor });

    await writeDaybookEntry(tx, {
      companyId,
      txDate: clientDate,
      txType: "ADVANCE_REPAYMENT_DELETED",
      referenceId: repaymentId,
      referenceTable: "factory_advance_repayments",
      description: `Repayment deleted for ${worker?.fullName || "Worker"}: $${repayAmt.toFixed(2)} (advance #${repayment.advanceId})`,
      amountCurrency: repayAmt.toNumber(),
      currencyCode: "USD",
      amountUsd: repayAmt.toNumber(),
      createdBy: sessionUserId ?? undefined,
    });
    await logAudit(
      {
        userId,
        username: sessionUsername || userId,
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
}
