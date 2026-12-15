import { and, desc, eq, ne } from "drizzle-orm";
import { approvalRequests } from "@shared/schema";
import { db } from "../../db";
import { IGNORE_PROFORMA_ACTION } from "../factory/ignoreProformaApproval";

// Approval request lists for the approvals pages. Ignore-proforma requests have
// their own review flow and are never listed here.

/** Approval requests one user raised in a company, newest first (latest 100). */
export function listUserApprovalRequests(companyId: number, userId: string) {
  return db
    .select()
    .from(approvalRequests)
    .where(
      and(
        eq(approvalRequests.companyId, companyId),
        ne(approvalRequests.actionType, IGNORE_PROFORMA_ACTION),
        eq(approvalRequests.requestedByUserId, userId)
      )
    )
    .orderBy(desc(approvalRequests.requestedAt))
    .limit(100);
}

/** All approval requests of a company, optionally only one status, newest first (latest 300). */
export function listCompanyApprovalRequests(companyId: number, status: string | undefined) {
  return db
    .select()
    .from(approvalRequests)
    .where(
      and(
        eq(approvalRequests.companyId, companyId),
        ne(approvalRequests.actionType, IGNORE_PROFORMA_ACTION),
        status ? eq(approvalRequests.status, status) : undefined
      )
    )
    .orderBy(desc(approvalRequests.requestedAt))
    .limit(300);
}
