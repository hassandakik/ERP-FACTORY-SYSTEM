import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import { apiError } from "@shared/i18n/serverMessages";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { requireAuth } from "../../auth";
import { closedPeriodErrorResponse } from "../../lib/closedPeriodError";
import { logger } from "../../lib/logger";
import { clientRequestId, validateRequest, validatedInput } from "../../lib/validateRequest";
import {
  applyDepotHistoricalRent,
  previewDepotHistoricalRent,
} from "../../services/rental/depotHistoricalRentConversion";
import {
  applyDepotHistoricalLifecycle,
  previewDepotHistoricalLifecycle,
} from "../../services/rental/depotHistoricalRentLifecycle";
import { readMaliDepotContractDraft, saveMaliDepotContractDraft } from "../../services/rental/maliDepotContractDraft";
import { MALI_DEPOT_COMPANY } from "../../services/rental/depotHistoricalRentReview";
import { HistoricalRentConversionConflict } from "../../services/rental/historicalRentAllocation";
import {
  ActiveCompanyPermissionContextError,
  getActiveCompanyPermissionContext,
} from "../../services/security/activeCompanyPermissionContext";

const id = z.number().int().positive().max(2147483647);
const money = z.string().regex(/^\d{1,13}(\.\d{1,2})?$/);
const historicalRate = z.string().regex(/^\d{1,9}(\.\d{1,10})?$/);
const batch = z
  .object({
    contractId: id,
    originalRentAccountId: id,
    prepaidAccountId: id,
    cashAccountId: id,
    reason: z.string().trim().min(10).max(400),
    payments: z
      .array(
        z
          .object({
            voucherId: id,
            entryId: id,
            rentUsd: money,
            cashCreditUsd: money,
            historicalCfaPerUsd: historicalRate,
            settlementCfa: money,
            fxEvidence: z.string().trim().min(10).max(400),
            fxEvidenceType: z.enum(["VOUCHER_NARRATION_AND_SAME_DAY_ERP_RATE", "OWNER_ATTESTATION"]).optional(),
            provenanceType: z.literal("LEGACY_VOUCHER_ADOPTION").optional(),
            periods: z.array(z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/)).length(3),
          })
          .strict()
      )
      .length(4),
  })
  .strict();

const preview = { body: batch.extend({ clientRequestId }) };
const apply = {
  body: z
    .object({ batch, approvedHash: z.string().regex(/^[a-f0-9]{64}$/), confirm: z.literal(true), clientRequestId })
    .strict(),
};

const contractDraft = {
  body: z
    .object({
      unitId: id,
      tenantName: z.string().trim().min(1).max(160),
      prepaidAccountId: id,
      expenseAccountId: id,
      clientRequestId,
    })
    .strict(),
};

const lifecycleBatch = z
  .object({
    contractId: id,
    expenseAccountId: id,
    through: z.iso.date(),
    reason: z.string().trim().min(10).max(400),
  })
  .strict();
const lifecyclePreview = { body: lifecycleBatch.extend({ clientRequestId }) };
const lifecycleApply = {
  body: z
    .object({
      batch: lifecycleBatch,
      approvedHash: z.string().regex(/^[a-f0-9]{64}$/),
      confirm: z.literal(true),
      clientRequestId,
    })
    .strict(),
};

async function depotOwner(req: Request) {
  const context = await getActiveCompanyPermissionContext(req);
  if (
    context.companyId !== MALI_DEPOT_COMPANY ||
    !hasRolePermission(context.role, "company.owner") ||
    context.developerBypass
  ) {
    throw new ActiveCompanyPermissionContextError(
      "Mali Owner access is required.",
      403,
      "ACTIVE_COMPANY_ROLE_REQUIRED"
    );
  }
  return { userId: context.userId, username: req.session.username || context.userId };
}

function failed(res: Response, error: unknown) {
  const closed = closedPeriodErrorResponse(error);
  if (closed) return res.status(closed.status).json(closed.body);
  if (error instanceof ActiveCompanyPermissionContextError) {
    return res.status(error.status).json({ code: error.code, message: error.message });
  }
  if (error instanceof HistoricalRentConversionConflict) {
    return res.status(error.message.endsWith("_OWNER_REQUIRED") ? 403 : 409).json({ code: error.message });
  }
  if (error && typeof error === "object" && "status" in error && error.status === 409 && error instanceof Error) {
    return res.status(409).json({ message: error.message });
  }
  logger.error("[ERP/rental] Depot 1 source conversion refused", { error });
  return res.status(500).json(apiError("MALI_DEPOT_CONVERSION_FAILED"));
}

async function requireMaliDepotOwner(req: Request, res: Response, next: NextFunction) {
  try {
    await depotOwner(req);
  } catch (error: unknown) {
    failed(res, error);
    return;
  }
  next();
}

function registerDepotContractDraftRoutes(app: Express, prefix: string) {
  const path = `${prefix}/admin/mali-depot-1-contract-draft`;
  app.get(path, requireAuth, requireMaliDepotOwner, async (req: Request, res: Response) => {
    try {
      const actor = await depotOwner(req);
      res.set("Cache-Control", "no-store");
      return res.json({ draft: await readMaliDepotContractDraft(MALI_DEPOT_COMPANY, actor) });
    } catch (error: unknown) {
      return failed(res, error);
    }
  });
  app.post(
    path,
    requireAuth,
    requireMaliDepotOwner,
    validateRequest(contractDraft),
    async (req: Request, res: Response) => {
      try {
        const actor = await depotOwner(req);
        res.set("Cache-Control", "no-store");
        const { clientRequestId: _requestId, ...data } = validatedInput(req, contractDraft).body;
        const draft = await saveMaliDepotContractDraft(MALI_DEPOT_COMPANY, actor, data);
        return res.json({ draft });
      } catch (error: unknown) {
        return failed(res, error);
      }
    }
  );
}

export function registerDepotHistoricalRentRoutes(app: Express, prefix: string) {
  registerDepotContractDraftRoutes(app, prefix);
  const route = `${prefix}/admin/mali-depot-1-source-payment`;
  app.post(
    `${route}/preview`,
    requireAuth,
    requireMaliDepotOwner,
    validateRequest(preview),
    async (req: Request, res: Response) => {
      try {
        const actor = await depotOwner(req);
        const { clientRequestId: _requestId, ...data } = validatedInput(req, preview).body;
        const result = await previewDepotHistoricalRent(MALI_DEPOT_COMPANY, actor, data);
        return res.json({ ...result, applyEnabled: process.env.ERP_MALI_DEPOT_SOURCE_CONVERSION === "reviewed" });
      } catch (error: unknown) {
        return failed(res, error);
      }
    }
  );
  app.post(
    `${route}/apply`,
    requireAuth,
    requireMaliDepotOwner,
    validateRequest(apply),
    async (req: Request, res: Response) => {
      try {
        const actor = await depotOwner(req);
        if (process.env.ERP_MALI_DEPOT_SOURCE_CONVERSION !== "reviewed") {
          return res.status(409).json({ code: "MALI_DEPOT_CONVERSION_DISABLED" });
        }
        const body = validatedInput(req, apply).body;
        return res.json(await applyDepotHistoricalRent(MALI_DEPOT_COMPANY, actor, body.batch, body.approvedHash));
      } catch (error: unknown) {
        return failed(res, error);
      }
    }
  );
  for (const operation of ["recognize", "reverse"] as const) {
    app.post(
      `${route}/${operation}/preview`,
      requireAuth,
      requireMaliDepotOwner,
      validateRequest(lifecyclePreview),
      async (req: Request, res: Response) => {
        try {
          const actor = await depotOwner(req);
          const { clientRequestId: _requestId, ...data } = validatedInput(req, lifecyclePreview).body;
          const result = await previewDepotHistoricalLifecycle(MALI_DEPOT_COMPANY, actor, data, operation);
          return res.json({ ...result, applyEnabled: process.env.ERP_MALI_DEPOT_SOURCE_CONVERSION === "reviewed" });
        } catch (error: unknown) {
          return failed(res, error);
        }
      }
    );
    app.post(
      `${route}/${operation}/apply`,
      requireAuth,
      requireMaliDepotOwner,
      validateRequest(lifecycleApply),
      async (req: Request, res: Response) => {
        try {
          const actor = await depotOwner(req);
          if (process.env.ERP_MALI_DEPOT_SOURCE_CONVERSION !== "reviewed") {
            return res.status(409).json({ code: "MALI_DEPOT_CONVERSION_DISABLED" });
          }
          const data = validatedInput(req, lifecycleApply).body;
          return res.json(
            await applyDepotHistoricalLifecycle(MALI_DEPOT_COMPANY, actor, data.batch, operation, data.approvedHash)
          );
        } catch (error: unknown) {
          return failed(res, error);
        }
      }
    );
  }
}
