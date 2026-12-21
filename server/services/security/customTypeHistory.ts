import { and, desc, eq, like } from "drizzle-orm";
import { auditLog } from "@shared/schema";
import { db } from "../../db";
import { directoryKey } from "./customUserTypes";

export async function readCustomTypeHistory(companyId: number) {
  return db
    .select({
      id: auditLog.id,
      username: auditLog.username,
      action: auditLog.action,
      createdAt: auditLog.createdAt,
      changes: auditLog.changes,
    })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.companyId, companyId),
        eq(auditLog.tableName, "system_settings"),
        like(auditLog.recordIdentifier, directoryKey(companyId) + "/%")
      )
    )
    .orderBy(desc(auditLog.id))
    .limit(50);
}
