// Extracted from ./accountMigrationRoundTripRoutes.ts to keep that module under the source-size cap.
import type { Response } from "express";
import { logger } from "../../lib/logger";
import { CompanyAccessError } from "../../security/companyAccessBoundary";
import { AccountMigrationConflict } from "./registerAccountMigrationPendingRoutes";
import { sendHttpError } from "../../lib/httpHandlers";
import { AccountMigrationRoundTripConflict } from "../../services/admin/getOrCreateMigrationClearingAccount";

export function respondWithError(res: Response, error: unknown) {
  if (error instanceof CompanyAccessError) {
    return res.status(error.status).json({ message: error.message, code: error.code });
  }
  if (error instanceof AccountMigrationRoundTripConflict || error instanceof AccountMigrationConflict) {
    return res.status(error.status).json({ message: error.message });
  }
  logger.error("[AccountMigration] Round-trip return failed", { error });
  return sendHttpError(res, error);
}
