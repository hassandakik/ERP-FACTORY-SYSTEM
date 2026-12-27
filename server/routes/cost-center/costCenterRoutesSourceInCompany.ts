// Extracted from ./costCenterRoutes.ts to keep that module under the source-size cap.
import type { Request, Response } from "express";
import type { PoolClient } from "pg";
import { logger } from "../../lib/logger";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { replyToPermissionContextError } from "../../lib/permissionContextReply";
import { sendHttpError } from "../../lib/httpHandlers";
import { EDIT_ROLES, READ_ROLES, ApiError } from "../../services/cost-center/costCenterSources";

export async function identity(req: Request, write: boolean) {
  const context = await getActiveCompanyPermissionContext(req);
  if (!(write ? EDIT_ROLES : READ_ROLES).has(context.role)) {
    throw new ApiError(403, "Accounting cost center permission required");
  }
  return {
    companyId: context.companyId,
    userId: context.userId,
    username: String(req.session.username || context.userId),
  };
}

export function sendError(res: Response, error: unknown) {
  if (error instanceof ApiError) return res.status(error.status).json({ message: error.message });
  if (replyToPermissionContextError(res, error)) return;
  if (error && typeof error === "object") {
    const code = String((error as { code?: string }).code || "");
    if (code === "42P01") {
      return res
        .status(503)
        .json({ message: "Cost centers are not installed yet", code: "COST_CENTERS_NOT_INSTALLED" });
    }
    if (code === "22007" || code === "22008") return res.status(400).json({ message: "Invalid date" });
    if (code === "23505") return res.status(409).json({ message: "Cost center or allocation already exists" });
    if (code === "23503" || code === "23514" || code === "P0001") {
      return res.status(409).json({ message: "Cost center hierarchy or source allocation is invalid" });
    }
  }
  logger.error("Cost center allocation request failed", { module: "cost-centers", error });
  return sendHttpError(res, error, { message: "Cost center operation failed" });
}

type Actor = Awaited<ReturnType<typeof identity>>;

export async function audit(
  client: PoolClient,
  actor: Actor,
  action: "create" | "update" | "delete",
  tableName: string,
  recordId: number | null,
  reference: string,
  before: unknown,
  after: unknown
) {
  await client.query(
    "INSERT INTO audit_log (user_id, username, company_id, action, table_name, record_id, record_identifier, changes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)",
    [
      actor.userId,
      actor.username,
      actor.companyId,
      action,
      tableName,
      recordId,
      reference,
      JSON.stringify({ snapshot: { old: before, new: after } }),
    ]
  );
}
