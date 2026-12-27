// Extracted from ./factoryInsuranceRoutes.ts to keep that module under the source-size cap.
import { isCompanyIsolationError } from "../../../services/security/requestCompanyScope";
import { apiError } from "@shared/i18n/serverMessages";
import { sendHttpError } from "../../../lib/httpHandlers";

export function sendRouteError(res: import("express").Response, error: unknown, fallback: string): void {
  if (isCompanyIsolationError(error)) {
    res.status(403).json(apiError("ROLE_FORBIDDEN"));
    return;
  }
  const hasOwnMessage = error instanceof Error && error.message;
  sendHttpError(res, error, hasOwnMessage ? {} : { message: fallback });
}
