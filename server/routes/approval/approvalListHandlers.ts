import { isPrivilegedRole } from "../../lib/privilegedRoles";
import type { Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { listCompanyApprovalRequests, listUserApprovalRequests } from "../../services/approval/approvalRequestLists";
import { getSessionUserId } from "../../lib/requestContext";

/** Approval requests raised by the current user in the current company (latest 100). */
export async function listMyApprovals(req: Request, res: Response) {
  try {
    const userId = getSessionUserId(req);
    const companyId = req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });
    const rows = await listUserApprovalRequests(companyId, userId);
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
    const rows = await listCompanyApprovalRequests(
      companyId,
      status && typeof status === "string" ? status : undefined
    );
    res.json(rows);
  } catch (e: unknown) {
    res.status(500).json({ message: getErrorMessage(e) });
  }
}
