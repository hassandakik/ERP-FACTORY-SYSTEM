import { ZambiaVoucherRateError } from "../accounting/zambia/zambiaVoucherRatePolicy";
import { eq, and } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import type Decimal from "decimal.js";
import { MoneyDecimal } from "../../lib/money";
import { ledgerAccounts } from "@shared/schema";

/**
 * Finds or creates a salary expense account inside the posting transaction, so
 * a failed payment leaves no account behind and two concurrent payments cannot
 * create it twice (unique (company_id, code)).
 */
export async function salaryExpenseAccountTx(
  tx: DbTransaction,
  companyId: number,
  code: string,
  name: string
): Promise<number> {
  await tx
    .insert(ledgerAccounts)
    .values({ companyId, code, name, accountType: "Expense", openingBalance: "0", active: true })
    .onConflictDoNothing();
  const [account] = await tx
    .select({ id: ledgerAccounts.id })
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, code)))
    .limit(1);
  return account.id;
}

export function validateSalaryRate(usesNative: boolean, salaryRate: string | null | undefined) {
  if (usesNative && (!salaryRate || !new MoneyDecimal(salaryRate).isFinite() || new MoneyDecimal(salaryRate).lte(0)))
    throw new ZambiaVoucherRateError("Approved salary exchange rate unavailable for payment date.");
}

export function groupPayments(
  parsedPayments: { employeeId: number; amount: Decimal; useNativeSalary: boolean }[],
  bulkPayEmpGroupMap: Map<number, string>,
  bulkPayByGroup: Map<string, Decimal>
) {
  for (const p of parsedPayments) {
    const grp = (bulkPayEmpGroupMap.get(p.employeeId) || "").trim() || "__default__";
    bulkPayByGroup.set(grp, (bulkPayByGroup.get(grp) ?? new MoneyDecimal(0)).plus(p.amount));
  }
}

export function usesNativeInput(fxRate: string | null, usesNative: boolean) {
  return !!fxRate && usesNative;
}

export function collectPayGroups(
  bulkPayGroupMemberships: { employeeId: number; groupName: string }[],
  bulkPayEmpGroupMap: Map<number, string>
) {
  for (const row of bulkPayGroupMemberships) {
    if (!bulkPayEmpGroupMap.has(row.employeeId)) bulkPayEmpGroupMap.set(row.employeeId, row.groupName);
  }
}
