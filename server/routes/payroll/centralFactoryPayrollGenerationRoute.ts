import type { Express, Request, Response, RequestHandler } from "express";
import { getClientDate } from "../../lib/dateUtils";
import { getErrorMessage, sendHttpError, translateDatabaseError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { notifyFactoryCommitted } from "../../lib/factoryLifecycleNotifications";
import { checkFactoryAdmin } from "../factory/helpers/_helpers";
import { resolveActiveCompanyId } from "../helpers/resolveActiveCompanyId";
import { logAudit } from "../../services/helpers/auditHelpers";
import { generateFactoryPayrollBatch } from "../../services/payroll/factoryPayrollGenerationService";
import { PayrollPeriodOverlapError } from "../../services/payroll/payrollPeriodOverlapPolicy";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { getSessionUserId } from "../../lib/requestContext";

// The handler reads the dates with String() and the generation service answers
// its own 400s for a missing company or bad dates. The client still sends
// companyId; the company comes from the session, and the access boundary
// refuses a body companyId that names another company.
const generatePayrollInput = {
  query: emptyQuery,
  body: z
    .strictObject({
      companyId: z.union([z.number(), z.string()]).optional(),
      startDate: z.string().optional(),
      endDate: z.string().optional(),
    })
    .optional(),
} satisfies RequestSchemas;

function statusForGenerationError(error: unknown): number {
  if (error instanceof PayrollPeriodOverlapError) return error.status;
  const message = getErrorMessage(error);
  if (/required|invalid|YYYY-MM-DD|cannot be after|No active workers/i.test(message)) {
    return 400;
  }
  return 500;
}

/**
 * The only handler for factory payroll generation.
 *
 * This route preserves the legacy response shape (an array of payroll rows)
 * while owning generation in one transaction.
 */
export function registerCentralFactoryPayrollGenerationRoute(app: Express, requireAuth: RequestHandler): void {
  app.post(
    "/api/factory/payroll/generate",
    requireAuth,
    validateRequest(generatePayrollInput),
    async (req: Request, res: Response) => {
      try {
        if (!checkFactoryAdmin(req, res)) return;

        const companyId = resolveActiveCompanyId(req) ?? 0;
        const startDate = String(req.body?.startDate ?? "");
        const endDate = String(req.body?.endDate ?? "");
        // Phase 21 (B): the generation audit is written on the batch's transaction.
        const result = await generateFactoryPayrollBatch(
          {
            companyId,
            startDate,
            endDate,
            txDate: getClientDate(req),
            createdBy: req.session?.userId ? String(req.session.userId) : null,
          },
          async (tx, generated) => {
            if (generated.createdCount <= 0) return;
            await logAudit(
              {
                userId: getSessionUserId(req),
                username: req.session.username || getSessionUserId(req),
                companyId,
                action: "create",
                tableName: "factory_payrolls",
                recordId: null,
                recordIdentifier: `Payroll generated — ${generated.createdCount} worker(s), ${startDate} to ${endDate}`,
                changes: {
                  atomicBatch: { old: false, new: true },
                  createdCount: { old: 0, new: generated.createdCount },
                },
              },
              tx
            );
          }
        );

        if (result.replayed) res.setHeader("X-Idempotent-Replay", "true");

        if (!result.replayed && result.payrolls.length > 0) {
          notifyFactoryCommitted({
            eventType: "FACTORY_PAYROLL_GENERATED",
            companyId,
            entityType: "factory_payroll",
            entityId: result.payrolls[0].id,
            userId: req.session.userId,
            reference: `${result.payrolls.length} workers (${startDate}–${endDate})`,
            title: "Factory payroll generated",
          });
        }
        res.json(result.payrolls);
      } catch (error: unknown) {
        if (translateDatabaseError(error)) {
          sendHttpError(res, error);
          return;
        }

        const status = statusForGenerationError(error);
        if (status === 500) logger.error("Atomic payroll generation failed", { error });
        res.status(status).json({ message: getErrorMessage(error) });
      }
    }
  );
}
