// Statement rows with a running balance, built from loadWorkerStatementData.
import { businessDayOf } from "../../lib/dateUtils";
import { db } from "../../db";
import { eq } from "drizzle-orm";
import { companies } from "@shared/schema";
import { MoneyDecimal, toMoney } from "../../lib/money";
import type { WorkerStatementData } from "./workerStatementData";

// Build entries
type WorkerStatementPdfEntry = {
  date: string;
  type: string;
  description: string;
  debit: number;
  credit: number;
};

export async function buildWorkerStatementEntries({
  advances,
  receipts,
  payrolls,
  companyId,
  timezone,
}: Pick<WorkerStatementData, "advances" | "payrolls" | "receipts" | "companyId" | "timezone">) {
  const entries: WorkerStatementPdfEntry[] = [];
  for (const adv of advances) {
    entries.push({
      date: adv.advanceDate,
      type: "Advance",
      description: adv.notes || "Advance payment",
      debit: toMoney(adv.amount).toNumber(),
      credit: 0,
    });
  }
  for (const receipt of receipts) {
    entries.push({
      date: receipt.date,
      type: "Receipt",
      description: receipt.description || `Repayment of advance #${receipt.advanceId}`,
      debit: 0,
      credit: toMoney(receipt.amount).toNumber(),
    });
  }
  for (const pr of payrolls) {
    const paidDate = pr.paidAt ? businessDayOf(pr.paidAt, timezone) : pr.periodEnd;
    entries.push({
      date: paidDate,
      type: "Payroll",
      description: `Payroll ${pr.periodStart} to ${pr.periodEnd}`,
      debit: 0,
      credit: toMoney(pr.netSalary).toNumber(),
    });
  }
  entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  let running = new MoneyDecimal(0);
  const rowsWithBalance = entries.map((e) => {
    running = running.plus(e.debit).minus(e.credit);
    return { ...e, runningBalance: running.toNumber() };
  });

  // Company info
  const [co] = await db.select().from(companies).where(eq(companies.id, companyId));
  return { rowsWithBalance, co };
}
