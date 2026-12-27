import { db } from "../../db";
import { sql, and, inArray, desc } from "drizzle-orm";
import { auditLog } from "@shared/schema";
import { EXECUTE_ACTION, UNDO_ACTION } from "./accountMigrationTypes";
import type { CompanyAccessContext } from "../../security/companyAccessBoundary";

interface LoadPendingAccountMigrationsInput {
  context: CompanyAccessContext;
  companyIds: number[];
}

export function loadPendingAccountMigrations({ context, companyIds }: LoadPendingAccountMigrationsInput) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT
            set_config('app.company_scope_maintenance', 'off', true),
            set_config('app.current_company_id', ${String(context.activeCompanyId)}, true),
            set_config('app.authorized_company_ids', ${companyIds.join(",")}, true)`);
    return tx
      .select()
      .from(auditLog)
      .where(and(inArray(auditLog.companyId, companyIds), inArray(auditLog.action, [EXECUTE_ACTION, UNDO_ACTION])))
      .orderBy(desc(auditLog.createdAt))
      .limit(500);
  });
}
