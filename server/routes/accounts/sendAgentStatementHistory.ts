import type { Request, Response } from "express";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import {
  getActiveCompanyPermissionContext,
  ActiveCompanyPermissionContextError,
} from "../../services/security/activeCompanyPermissionContext";
import { loadErpReportHiddenFields } from "../../services/security/filterReportReadAccess";
import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import {
  completeHistoryRequested,
  serveCompleteHistory,
  sendHistoryCapacityError,
} from "../../lib/completeHistorySnapshot";
import { withHistoryReadSnapshot } from "../../lib/withHistoryReadSnapshot";
import { loadAgentOpeningBalance } from "../../services/accounting/balances/loadAgentOpeningBalance";
import { validateStatementDateRange } from "../../lib/accountStatementExportSafety";
import { HttpError } from "../../lib/httpError";

export async function sendAgentStatementHistory(
  req: Request,
  res: Response,
  companyId: number | null,
  accountType: string,
  accountId: number,
  load: () => Promise<{ transactions: unknown[]; [key: string]: unknown }>
) {
  if (!completeHistoryRequested(req)) return res.json(await load());
  const context = await getActiveCompanyPermissionContext(req);
  if (
    context.companyId !== companyId ||
    context.assignedLocationId !== null ||
    hasRolePermission(context.role, "pos.terminal") ||
    context.posViewOnly
  )
    return res.status(403).json({ message: "Company-wide account statement access is restricted." });
  const hidden = hasRolePermission(context.role, "system.admin") ? [] : await loadErpReportHiddenFields(context.userId);
  if (
    hidden.includes("accounts_balances") ||
    hidden.includes("voucher_amounts") ||
    !(await hasCompanyFeaturePermissions(req, ["fld_account_balances"]))
  )
    return res.status(403).json({ message: "Account statement amounts are restricted." });
  const start = req.query.startDate,
    end = req.query.endDate;
  if ((start !== undefined && typeof start !== "string") || (end !== undefined && typeof end !== "string"))
    return res.status(400).json({ message: "Invalid statement date range." });
  const range = validateStatementDateRange(start, end);
  if (!range.ok) return res.status(400).json({ message: range.message });
  // Historic supplier references can depend on accessible linked companies.
  const accessible = [...(await getAccessibleCompanyIds(context.userId))].sort((a, b) => a - b);
  return await serveCompleteHistory(req, res, context, { accountType, accountId, start, end, accessible }, () =>
    withHistoryReadSnapshot(async () => {
      const payload = await load();
      const opening = await loadAgentOpeningBalance(context.companyId, accountType, accountId, start);
      const notInLedger = payload.notInLedger as { rows?: unknown[] } | undefined;
      const memo = notInLedger?.rows ?? [];
      if (!Array.isArray(payload.transactions) || !Array.isArray(memo)) throw new Error("Incomplete statement source");
      return {
        items: [
          ...payload.transactions.map((row) => ({ kind: "posted", row, memoIndex: null })),
          ...memo.map((row, memoIndex) => ({ kind: "memo", row, memoIndex })),
        ],
        metadata: { opening, postedCount: payload.transactions.length, memoCount: memo.length },
      };
    })
  );
}

export function sendAgentStatementHistoryError(res: Response, error: unknown): boolean {
  if (sendHistoryCapacityError(res, error)) return true;
  if (error instanceof ActiveCompanyPermissionContextError) {
    res.status(error.status).json({ message: error.message, code: error.code });
    return true;
  }
  if (error instanceof HttpError) {
    res.status(error.statusCode).json({ message: error.message });
    return true;
  }
  return false;
}
