import type { Request, Response } from "express";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { getErrorDetails } from "@shared/errorUtils";
import { logger } from "../../lib/logger";
import { storage } from "../../storage";
import { changeManagementPeriod } from "../../services/accounting/managementPeriodLock";
import { readManagementLockState } from "../../services/accounting/managementPeriodLockState";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { getSessionUserId } from "../../lib/requestContext";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { sendHttpError } from "../../lib/httpHandlers";

/** POST /api/fiscal-period/close with a managementAction: preview, lock or reopen the management lock. */
export async function changeManagementPeriodForRequest(req: Request, companyId: number) {
  const { periodEndDate, notes, managementAction } = req.body;
  const access = await getActiveCompanyPermissionContext(req);
  return changeManagementPeriod(
    companyId,
    {
      userId: getSessionUserId(req),
      username: req.session.username || "unknown",
      role: access.role,
    },
    {
      action: managementAction,
      date: periodEndDate,
      reason: notes,
      expectedRevision: req.body.expectedRevision,
      expectedSnapshotHash: req.body.expectedSnapshotHash,
    }
  );
}

/** The retained earnings account must exist, be Equity and belong to the company. */
export async function retainedEarningsAccountRefusal(accountId: number, companyId: number) {
  const retainedEarningsAccount = await storage.getLedgerAccountById(accountId);
  if (!retainedEarningsAccount) {
    return { status: 400, message: "Retained earnings account not found" };
  }
  if (retainedEarningsAccount.accountType !== "Equity") {
    return { status: 400, message: "Retained earnings account must be an Equity account" };
  }
  if (retainedEarningsAccount.companyId !== companyId) {
    return { status: 403, message: "Retained earnings account belongs to a different company" };
  }
  return null;
}

async function respondManagementLockState(req: Request, res: Response, companyId: number) {
  const access = await getActiveCompanyPermissionContext(req);
  if (!hasRolePermission(access.role, "company.privileged"))
    return res.status(403).json({ message: "Not authorized to manage this accounting period" });
  const company = await storage.getCompanyById(companyId);
  if (company?.companyType !== "erp") return res.json({ supported: false, current: null });
  return res.json({ supported: true, current: await readManagementLockState(companyId) });
}

/** GET /api/fiscal-period/closures: closures, or with ?management=1 the management lock state. */
export async function handleFiscalPeriodClosures(req: Request, res: Response) {
  try {
    if (!req.session.currentCompanyId) {
      return sendNoCompanySelected(res);
    }

    if (req.query.management === "1") return await respondManagementLockState(req, res, req.session.currentCompanyId);
    const closures = await storage.getFiscalPeriodClosures(req.session.currentCompanyId);
    res.json(closures);
  } catch (error: unknown) {
    const details = getErrorDetails(error);
    const cause =
      typeof error === "object" && error !== null && "cause" in error ? getErrorDetails(error.cause) : undefined;
    const pgCode = cause?.code ?? details.code;
    logger.error("[GET /api/fiscal-period/closures] Failed to load closures", {
      error,
      companyId: req.session.currentCompanyId,
      pgCode,
    });
    if (pgCode === "42703" || pgCode === "42P01") {
      return res.status(503).json({
        message: "The fiscal-period database schema needs an administrator update.",
        code: "FISCAL_PERIOD_SCHEMA_OUTDATED",
      });
    }
    return sendHttpError(res, error, {
      code: "FISCAL_PERIOD_READ_FAILED",
      message: "Fiscal-period closures could not be loaded. Please contact an administrator.",
    });
  }
}
