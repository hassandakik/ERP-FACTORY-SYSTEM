import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { logger } from "../../lib/logger";
import { TradingImportError } from "../../services/intercompany/container-trading-workbook/containerTradingWorkbook";
import { CutoverAuditResourceError } from "../../services/intercompany/cutoverAuditResources";

import {
  commitPropertiesTestCutover,
  readPropertiesTestCutoverStatus,
} from "../../services/intercompany/propertiesTestCutoverExecution";
import {
  previewPropertiesCreditHandover,
  commitPropertiesCreditHandover,
} from "../../services/intercompany/properties-credit-handover/propertiesCreditHandover";
import { runAuditRequest } from "./sendAuditResult";
import { id, date, testCommitInput } from "./propertiesCutoverInputs";
import { actor, sendError } from "./propertiesCutoverResponses";

export function registerTestCutoverRoutes(app: Express) {
  app.get(
    "/api/intercompany-container-trading/test-cutover-status",
    requireAuth,
    requireRole("Developer"),
    async (req, res) => {
      try {
        const query = z
          .strictObject({
            erpCompanyId: z.string().regex(/^\d+$/).transform(Number).pipe(id),
            asOf: date,
            creditHandover: z.literal("1").optional(),
          })
          .parse(req.query);
        res.set("Cache-Control", "no-store");
        return res.json(
          query.creditHandover === "1"
            ? await previewPropertiesCreditHandover({ ...actor(req), ...query })
            : await readPropertiesTestCutoverStatus({ ...actor(req), ...query })
        );
      } catch (error) {
        return sendError(res, error);
      }
    }
  );
  app.post(
    "/api/intercompany-container-trading/test-cutover-commit",
    requireAuth,
    requireRole("Developer"),
    validateRequest(testCommitInput),
    async (req, res) => {
      try {
        const input = testCommitInput.body.parse(req.body);
        const request = { ...actor(req), ...input };
        // Keep the admission lock until the actual transaction has committed or
        // rolled back. Never stream a successful response before COMMIT returns.
        return await runAuditRequest(res, async () => {
          const result =
            "mode" in request
              ? await commitPropertiesCreditHandover(request)
              : await commitPropertiesTestCutover(request);
          res.set("Cache-Control", "no-store");
          return res.json(result);
        });
      } catch (error) {
        if (isCutoverInputError(error)) return sendError(res, error);
        return respondToCutoverFailure(res, error);
      }
    }
  );
}

function isCutoverInputError(error: unknown) {
  return (
    error instanceof TradingImportError || error instanceof CutoverAuditResourceError || error instanceof z.ZodError
  );
}

function readDatabaseError(error: unknown) {
  const cause = error instanceof Error ? (error.cause ?? error) : error;
  const postgres =
    cause && typeof cause === "object" ? (cause as { code?: unknown; message?: unknown; constraint?: unknown }) : {};
  const databaseCode = typeof postgres.code === "string" && /^[0-9A-Z]{5}$/.test(postgres.code) ? postgres.code : null;
  const databaseConstraint =
    typeof postgres.constraint === "string" && /^[a-zA-Z0-9_]+$/.test(postgres.constraint) ? postgres.constraint : null;
  return { postgres, databaseCode, databaseConstraint };
}
function respondToCutoverFailure(res: import("express").Response, error: unknown) {
  const { postgres, databaseCode, databaseConstraint } = readDatabaseError(error);
  const reviewedGuard =
    typeof postgres.message === "string" &&
    [
      "Properties enrollment requires a consistent reviewed parent and account pair",
      "Reporting pair does not match enrolled cutover",
      "Reporting pair account is foreign, inactive or already assigned",
      "Reporting pair differs from reviewed former credit pair",
      "Reporting pair differs from new parent credit pair",
      "Reporting pair differs from verified resale supplier and receivable",
      "Migration clearing needs the explicit verified account link",
    ].includes(postgres.message)
      ? postgres.message
      : null;
  logger.error("Isolated Properties test cutover failed or commit outcome needs reconciliation", {
    error,
    databaseCode,
    databaseConstraint,
    reviewedGuard,
  });
  return sendCutoverFailure(res, error, databaseCode, reviewedGuard);
}
function sendCutoverFailure(
  res: import("express").Response,
  error: unknown,
  databaseCode: string | null,
  reviewedGuard: string | null
) {
  if (res.destroyed || res.headersSent) return;
  res.set("Cache-Control", "no-store");
  // A lost COMMIT response can be ambiguous. The durable event status is
  // authoritative; never tell the operator to retry blindly.
  const detail = error instanceof Error ? error.message : "";
  // Database-driver errors can include full SQL and private bind values.
  // Keep those in restricted server logs, not in the browser response.
  const message = /^Failed query:|\b(?:SELECT|INSERT INTO|UPDATE|DELETE FROM)\s+(?:public\.)?["\w]/i.test(detail)
    ? (reviewedGuard ??
      "Database rejected the test transfer" +
        (databaseCode ? " (SQLSTATE " + databaseCode + ")" : "") +
        "; inspect the server logs")
    : detail || "Test transfer failed";
  return res.status(409).json({
    message: message.slice(0, 12000) + ". Check test cutover status before any retry.",
    code: "TEST_CUTOVER_CHECK_STATUS",
  });
}
