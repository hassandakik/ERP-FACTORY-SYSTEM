import { isPrivilegedRole } from "../../lib/privilegedRoles";
import type { Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { approvalRequests } from "@shared/schema";
import { eq, and, desc, ne } from "drizzle-orm";
import { IGNORE_PROFORMA_ACTION } from "../../services/factory/ignoreProformaApproval";
import { getSessionUserId } from "../../lib/requestContext";

/** Approval requests raised by the current user in the current company (latest 100). */
export async function listMyApprovals(req: Request, res: Response) {
  try {
    const userId = getSessionUserId(req);
    const companyId = req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });
    const rows = await db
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
    res.json(rows);
  } catch (e: unknown) {
    res.status(500).json({ message: getErrorMessage(e) });
  }
}

/** All approval requests for the company (privileged roles only), optionally filtered by status. */
export async function listCompanyApprovals(req: Request, res: Response) {
  try {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });
    if (!isPrivilegedRole(req.session.currentRole)) {
      return res.status(403).json({ message: "Access denied" });
    }
    const { status } = req.query;
    const byStatus = status && typeof status === "string" ? eq(approvalRequests.status, status) : undefined;
    const rows = await db
      .select()
      .from(approvalRequests)
      .where(
        and(
          eq(approvalRequests.companyId, companyId),
          ne(approvalRequests.actionType, IGNORE_PROFORMA_ACTION),
          byStatus
        )
      )
      .orderBy(desc(approvalRequests.requestedAt))
      .limit(300);
    res.json(rows);
  } catch (e: unknown) {
    res.status(500).json({ message: getErrorMessage(e) });
  }
}
