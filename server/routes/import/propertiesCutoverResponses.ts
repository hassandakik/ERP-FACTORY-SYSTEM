import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request, Response } from "express";
import { z } from "zod";
import { logger } from "../../lib/logger";
import { TradingImportError } from "../../services/intercompany/container-trading-workbook/containerTradingWorkbook";
import { CutoverAuditResourceError } from "../../services/intercompany/cutoverAuditResources";
import { knownError, knownErrorReply } from "../../lib/knownErrorReply";
import { sendHttpError } from "../../lib/httpHandlers";

export function actor(req: Request) {
  const propertiesCompanyId = Number(req.session.currentCompanyId);
  const userId = req.session.userId;
  const role = req.session.currentRole ?? "";
  if (
    !Number.isSafeInteger(propertiesCompanyId) ||
    propertiesCompanyId <= 0 ||
    !userId ||
    !hasRolePermission(role, "system.developer")
  ) {
    throw new TradingImportError(403, "Choose Properties and sign in as Developer");
  }
  return { propertiesCompanyId, userId, role };
}
const replyToKnownError = knownErrorReply([knownError(CutoverAuditResourceError), knownError(TradingImportError)]);

export function sendError(res: Response, error: unknown) {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) {
    // Never complete a partial JSON document with an error or a partial baseline.
    res.destroy();
    return;
  }
  res.set("Cache-Control", "no-store");
  if (replyToKnownError(res, error)) return;
  if (error instanceof z.ZodError) return res.status(400).json({ message: "Invalid audit parameters" });
  logger.error("Properties historical cutover audit failed", { error });
  return sendHttpError(res, error, { message: "Audit failed. No partial baseline or posting was committed." });
}
