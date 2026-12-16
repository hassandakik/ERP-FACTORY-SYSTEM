// Extracted from ./immutableStockTransferRevisionRoutes.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import {
  getActiveCompanyPermissionContext,
  ActiveCompanyPermissionContextError,
} from "../../services/security/activeCompanyPermissionContext";
import { getPosDaybookLocations } from "../../services/pos/posDaybookTransferAccess";
import { canReadCompleteRevision } from "../../services/security/filterReportReadPolicy";
import type { Request, Response } from "express";
import { listImmutableStockTransferRevisions } from "../../services/immutable-stock-transfer-revision-lifecycle/immutableStockTransferRevisionLifecycle";
import { sendError } from "./immutableStockTransferRevisionRoutesHelpers";

/**
 * Register before the legacy revision handlers. These routes own the immutable
 * lifecycle while preserving the existing public endpoint paths.
 */
export async function sendAuthorizedRevisionHistory(
  req: Request,
  res: Response,
  companyId: number,
  transferId: number
) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const context = await getActiveCompanyPermissionContext(req);
    if (context.companyId !== companyId) return res.status(403).json({ message: "Company scope mismatch" });
    const pos = hasRolePermission(context.role, "pos.terminal");
    const allowed =
      context.assignedLocationId !== null
        ? new Set([context.assignedLocationId])
        : pos
          ? new Set((await getPosDaybookLocations(context)).keys())
          : null;
    const revisions = await listImmutableStockTransferRevisions(companyId, transferId);
    if (
      allowed !== null &&
      (!allowed.size || revisions.some((revision) => !canReadCompleteRevision(revision, allowed)))
    )
      return res.status(403).json({ message: "Complete revision history is outside your assigned location scope" });
    return res.json(revisions);
  } catch (error) {
    if (error instanceof ActiveCompanyPermissionContextError)
      return res.status(error.status).json({ message: error.message, code: error.code });
    return sendError(res, error, "Read");
  }
}
