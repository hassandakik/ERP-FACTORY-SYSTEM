import { ledgerAccounts } from "@shared/schema";
import { and, eq, like, isNull } from "drizzle-orm";
import { db } from "../../db";
import {
  migrateLegacyEmployeeAccountTx,
  LegacyEmployeeAccountRefusal,
} from "../accounting/legacyEmployeeAccountMigration";
import type { VoucherRetirementActor } from "../accounting/voucher-retirement/voucherRetirementHelpers";

/** Every live EMP-* account of the company, in one transaction; a refused account is listed as skipped and left as it was. */
export async function migrateAllLegacyEmployeeAccounts(companyId: number, actor: VoucherRetirementActor) {
  return await db.transaction(async (tx) => {
    const empAccounts = await tx
      .select({ id: ledgerAccounts.id, code: ledgerAccounts.code })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.companyId, companyId),
          like(ledgerAccounts.code, "EMP-%"),
          isNull(ledgerAccounts.deletedAt)
        )
      )
      .orderBy(ledgerAccounts.id);
    const rows: Array<{
      accountCode: string;
      accountId: number;
      employeeCode: string;
      migratedEntries: number;
      status: "migrated" | "deleted" | "skipped";
      code?: string;
      message: string;
    }> = [];
    for (const account of empAccounts) {
      const employeeCode = account.code.slice("EMP-".length);
      try {
        const result = await migrateLegacyEmployeeAccountTx(tx, { companyId, accountId: account.id, actor });
        rows.push({
          accountCode: account.code,
          accountId: account.id,
          employeeCode,
          migratedEntries: result.migratedEntries,
          status: result.migratedEntries > 0 ? "migrated" : "deleted",
          message:
            result.migratedEntries > 0
              ? `Migrated ${result.migratedEntries} entries to employee ${employeeCode}`
              : "Account had no entries, soft-deleted",
        });
      } catch (error: unknown) {
        // Every refusal is raised before the account or its lines change.
        if (!(error instanceof LegacyEmployeeAccountRefusal)) throw error;
        rows.push({
          accountCode: account.code,
          accountId: account.id,
          employeeCode,
          migratedEntries: 0,
          status: "skipped",
          code: error.code,
          message: error.message,
        });
      }
    }
    return rows;
  });
}
