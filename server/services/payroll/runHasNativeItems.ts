import { eq } from "drizzle-orm";
import { erpPayrollRunItems } from "@shared/schema";
import { db } from "../../db";

export async function runHasNativeItems(runId: number) {
  const rows = await db
    .select({ nativeSalaryZmw: erpPayrollRunItems.nativeSalaryZmw })
    .from(erpPayrollRunItems)
    .where(eq(erpPayrollRunItems.runId, runId));
  return rows.some((item) => item.nativeSalaryZmw != null);
}
