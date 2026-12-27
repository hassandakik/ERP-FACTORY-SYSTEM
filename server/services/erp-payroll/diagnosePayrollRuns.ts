import { db } from "../../db";
import { erpPayrollRuns, erpPayrollRunItems, vouchers } from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import { storage } from "../../storage";

export async function diagnosePayrollRuns(companyId: number) {
  const allRuns = await db.select().from(erpPayrollRuns).where(eq(erpPayrollRuns.companyId, companyId));
  const paidRuns = allRuns.filter((r) => r.status === "PAID");

  const allAccounts = await storage.getAllLedgerAccounts(companyId);
  const salaryExpenseAccount = allAccounts.find((a) => a.code === "SALARY_EXPENSE");

  const runDetails = await Promise.all(
    paidRuns.map(async (run) => {
      const items = await db.select().from(erpPayrollRunItems).where(eq(erpPayrollRunItems.runId, run.id));
      const salVouchers = await db
        .select()
        .from(vouchers)
        .where(
          and(
            eq(vouchers.companyId, companyId),
            sql`${vouchers.voucherNumber} LIKE ${"SAL-" + run.id + "-%"}`,
            isNull(vouchers.deletedAt)
          )
        );
      const allVouchersForRun = await db
        .select()
        .from(vouchers)
        .where(and(eq(vouchers.companyId, companyId), sql`${vouchers.voucherNumber} LIKE ${"SAL-" + run.id + "-%"}`));
      return {
        runId: run.id,
        status: run.status,
        date: run.date,
        itemCount: items.length,
        itemGroupNames: [...new Set(items.map((i) => i.groupName || "(none)"))],
        salVouchersActive: salVouchers.map((v) => ({ id: v.id, number: v.voucherNumber })),
        allVouchersIncDeleted: allVouchersForRun.map((v) => ({
          id: v.id,
          number: v.voucherNumber,
          deleted: !!v.deletedAt,
        })),
      };
    })
  );
  return {
    companyId,
    totalRuns: allRuns.length,
    paidRuns: paidRuns.length,
    salaryExpenseAccount: salaryExpenseAccount
      ? { id: salaryExpenseAccount.id, code: salaryExpenseAccount.code }
      : null,
    runs: runDetails,
  };
}
