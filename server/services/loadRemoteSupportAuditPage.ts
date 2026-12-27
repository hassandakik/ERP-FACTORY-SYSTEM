import { db } from "../db";
import { auditLog } from "@shared/schema";
import { desc, sql, type SQL } from "drizzle-orm";

interface LoadRemoteSupportAuditPageInput {
  whereClause: SQL<unknown> | undefined;
  pageSize: number;
  page: number;
}

export async function loadRemoteSupportAuditPage({ whereClause, pageSize, page }: LoadRemoteSupportAuditPageInput) {
  const [logs, countRows] = await Promise.all([
    db
      .select({
        id: auditLog.id,
        userId: auditLog.userId,
        username: auditLog.username,
        companyId: auditLog.companyId,
        action: auditLog.action,
        tableName: auditLog.tableName,
        recordId: auditLog.recordId,
        recordIdentifier: auditLog.recordIdentifier,
        changes: auditLog.changes,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog)
      .where(whereClause)
      .orderBy(desc(auditLog.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(auditLog)
      .where(whereClause),
  ]);
  const total = countRows[0]?.count ?? 0;
  return { logs, total };
}
