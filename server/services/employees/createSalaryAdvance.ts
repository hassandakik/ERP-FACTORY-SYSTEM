import type { DbTransaction } from "../../db";
import { db } from "../../db";
import { vouchers, voucherEntries, salaryAdvances } from "@shared/schema";
import { postErpVoucherTx, pairLines } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { and, eq } from "drizzle-orm";
import { writeVoucherAuditTx } from "../helpers/voucherAuditTrail";
import { writeAuditEvent } from "../audit";
import type { PostingActor } from "../accounting";

interface CreateSalaryAdvanceInput {
  cashAccountId: number | null;
  companyId: number;
  parsed: {
    companyId: number;
    employeeId: number;
    advanceDate: string;
    amount: string;
    remainingBalance: string;
    isOpeningBalance: boolean;
    voucherId?: number | null | undefined;
    notes?: string | null | undefined;
    fullyPaid?: boolean | undefined;
  };
  employee: { firstName: string; lastName: string; id: number };
  requestSourceId: string;
  postingActor: PostingActor;
  sessionUserId: string | undefined;
  sessionUsername: string | undefined;
}

async function auditSalaryAdvance(
  tx: DbTransaction,
  {
    auditVoucher,
    actor,
    created,
    sessionUserId,
    sessionUsername,
    companyId,
  }: {
    auditVoucher: { voucher: typeof vouchers.$inferSelect; entries: (typeof voucherEntries.$inferSelect)[] } | null;
    actor: { userId: string | undefined; username: string | undefined; companyId: number };
    created: {
      id: number;
      createdAt: Date;
      companyId: number;
      voucherId: number | null;
      employeeId: number;
      notes: string | null;
      amount: string;
      advanceDate: string;
      remainingBalance: string;
      fullyPaid: boolean;
      isOpeningBalance: boolean;
    };
    sessionUserId: string | undefined;
    sessionUsername: string | undefined;
    companyId: number;
  }
) {
  if (auditVoucher) {
    await writeVoucherAuditTx(tx, {
      actor,
      action: "create",
      voucherId: auditVoucher.voucher.id,
      before: null,
      after: auditVoucher,
      extra: { salaryAdvanceId: { new: created.id } },
    });
  }
  await writeAuditEvent(
    {
      userId: sessionUserId ?? "unknown",
      username: sessionUsername || "unknown",
      companyId,
      action: "create",
      tableName: "salary_advances",
      recordId: created.id,
      recordIdentifier: auditVoucher?.voucher.voucherNumber ?? null,
      changes: { salaryAdvance: { new: created } },
    },
    tx
  );
}

export function createSalaryAdvance({
  cashAccountId,
  companyId,
  parsed,
  employee,
  requestSourceId,
  postingActor,
  sessionUserId,
  sessionUsername,
}: CreateSalaryAdvanceInput) {
  return db.transaction(async (tx) => {
    let voucherId: number | null = null;
    let auditVoucher: {
      voucher: typeof vouchers.$inferSelect;
      entries: (typeof voucherEntries.$inferSelect)[];
    } | null = null;
    if (cashAccountId) {
      // Phase 22 (B): Dr employee / Cr cash through the central engine.
      const posted = await postErpVoucherTx(tx, {
        companyId,
        voucherType: "Payment",
        voucherDate: parsed.advanceDate,
        description: parsed.notes || `Salary advance for ${employee.firstName} ${employee.lastName}`,
        lines: pairLines(
          { employeeId: employee.id },
          { ledgerAccountId: cashAccountId },
          parsed.amount,
          "Salary advance"
        ),
        source: { type: "salary-advance", id: `${employee.id}:${requestSourceId}` },
        actor: postingActor,
      });
      const { voucher, entries } = posted;
      voucherId = voucher.id;
      if (posted.replayed) {
        // A resent request: the advance it created is returned, not added again.
        const [existing] = await tx
          .select()
          .from(salaryAdvances)
          .where(and(eq(salaryAdvances.companyId, companyId), eq(salaryAdvances.voucherId, voucher.id)));
        if (existing) return existing;
      }
      auditVoucher = { voucher, entries };
    }

    const [created] = await tx
      .insert(salaryAdvances)
      .values({ ...parsed, voucherId })
      .returning();

    const actor = { userId: sessionUserId, username: sessionUsername, companyId };
    await auditSalaryAdvance(tx, { auditVoucher, actor, created, sessionUserId, sessionUsername, companyId });
    return created;
  });
}
