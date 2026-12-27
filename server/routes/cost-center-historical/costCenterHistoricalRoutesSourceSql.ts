// Extracted from ./costCenterHistoricalRoutes.ts to keep that module under the source-size cap.
import type { Request, Response } from "express";
import { logger } from "../../lib/logger";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { replyToPermissionContextError } from "../../lib/permissionContextReply";
import { sendHttpError } from "../../lib/httpHandlers";
import {
  type Actor,
  rolesWrite,
  rolesRead,
  HistoryError,
} from "../../services/cost-center-historical/historicalSourceSql";

export async function actor(req: Request, write = false): Promise<Actor> {
  const ctx = await getActiveCompanyPermissionContext(req);
  if (!(write ? rolesWrite : rolesRead).has(ctx.role))
    throw new HistoryError(403, "Cost center accounting permission required");
  return {
    companyId: ctx.companyId,
    userId: ctx.userId,
    role: ctx.role,
    username: String(req.session.username || ctx.userId),
  };
}

export function errorResponse(res: Response, e: unknown) {
  if (e instanceof HistoryError) return res.status(e.status).json({ message: e.message });
  if (replyToPermissionContextError(res, e)) return;
  if (e && typeof e === "object") {
    const code = String((e as { code?: string }).code || "");
    if (code === "42P01")
      return res
        .status(503)
        .json({ message: "Cost centers are not installed yet", code: "COST_CENTERS_NOT_INSTALLED" });
    if (["23503", "23505", "23514", "P0001", "40001"].includes(code))
      return res.status(409).json({ message: "Historical allocation conflicts with a changed or protected source" });
  }
  logger.error("Cost center historical request failed", { module: "cost-centers", error: e });
  return sendHttpError(res, e, { message: "Historical cost center operation failed" });
}
