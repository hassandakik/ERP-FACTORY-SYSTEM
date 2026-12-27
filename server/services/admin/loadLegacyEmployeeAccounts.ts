import { db } from "../../db";
import { ledgerAccounts, voucherEntries } from "@shared/schema";
import { and, eq, like, sql } from "drizzle-orm";
import { storage } from "../../storage";

export async function loadLegacyEmployeeAccounts(companyId: number) {
  const allAccounts = await db
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), like(ledgerAccounts.code, "EMP-%")));

  // For each account, get usage count in voucher entries
  const accountsWithUsage = await Promise.all(
    allAccounts.map(async (account) => {
      const entries = await db
        .select({ count: sql<number>`count(*)` })
        .from(voucherEntries)
        .where(eq(voucherEntries.ledgerAccountId, account.id));

      const usageCount = entries[0]?.count || 0;

      // Extract employee code from EMP-{code}
      const employeeCode = account.code.replace("EMP-", "");

      // Try to find matching employee in the same company
      const employee = await storage.getEmployeeByCode(employeeCode);
      const employeeInSameCompany = employee && employee.companyId === companyId ? employee : null;

      return {
        id: account.id,
        code: account.code,
        name: account.name,
        accountType: account.accountType,
        isDeleted: !!account.deletedAt,
        deletedAt: account.deletedAt,
        usageCount,
        employeeCode,
        employeeId: employeeInSameCompany?.id || null,
        employeeName: employeeInSameCompany
          ? `${employeeInSameCompany.firstName} ${employeeInSameCompany.lastName}`
          : null,
        canMigrate: !!employeeInSameCompany && usageCount > 0,
        canDelete: usageCount === 0,
      };
    })
  );
  return {
    accounts: accountsWithUsage,
    totalCount: accountsWithUsage.length,
    activeCount: accountsWithUsage.filter((a) => !a.isDeleted).length,
    withEntriesCount: accountsWithUsage.filter((a) => a.usageCount > 0).length,
  };
}
