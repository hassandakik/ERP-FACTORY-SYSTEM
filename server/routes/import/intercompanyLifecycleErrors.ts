// Extracted from ./intercompany-receiving.ts
import type { Response } from "express";
import { z } from "zod";
import { logger } from "../../lib/logger";
import { IntercompanyEditError } from "../../services/intercompany/tradeSync";
import { sendHttpError } from "../../lib/httpHandlers";

export function fail(res: Response, error: unknown, operation: "lifecycle" | "delete-linked" = "lifecycle") {
  if (error instanceof IntercompanyEditError) {
    return res.status(error.status).json({ code: error.code, message: error.message });
  }
  if (error instanceof z.ZodError) {
    return res.status(422).json({
      code: "IC_PHASE5_INPUT",
      message: error.issues.map((issue) => issue.message).join("; "),
    });
  }
  logger.error("Phase 5 intercompany lifecycle refused", {
    operation,
    error,
    pgCode: typeof error === "object" && error != null && "code" in error ? String(error.code) : undefined,
    pgConstraint:
      typeof error === "object" && error != null && "constraint" in error ? String(error.constraint) : undefined,
  });
  if (operation === "delete-linked") {
    return res.status(409).json({
      code: "IC_DELETE_DATABASE_REFUSED",
      message:
        "The database refused the linked PO deletion; both companies and their vouchers remain unchanged. Ask a developer to inspect the IC_DELETE_DATABASE_REFUSED server log.",
    });
  }
  return sendHttpError(res, error, {
    code: "IC_PHASE5_INTERNAL",
    message: "No partial stock receipt or trade cancellation was saved. Refresh and reconcile the evidence.",
  });
}
