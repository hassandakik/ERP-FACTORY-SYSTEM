// Extracted from ./retailSackIntakeRoutes.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { saveSackInvoiceBatch } from "../services/retail/saveSackInvoiceBatch";
import { requireAuth, requireNonPOS } from "../auth";
import { SackCompanyAccessError } from "../services/retail/sackCompanyPermissions";
import { hasCompanyFeaturePermissions } from "../lib/permissionMiddleware";
import { getActiveCompanyPermissionContext } from "../services/security/activeCompanyPermissionContext";
import { requireRetailCompany } from "./retailCompanyGuard";
import { validateRequest } from "../lib/validateRequest";
import { getErrorMessage } from "../lib/httpHandlers";
import {
  getSackIntake,
  listFactorySackReservations,
  listSackIntakes,
  saveSackIntakeDraft,
  discardSackIntakeDraft,
} from "../services/retail/retailSackIntakeDraft";
import {
  findFactorySackCandidates,
  findInvoiceProductionCosts,
  findFactorySackSchema,
  linkFactorySackForIntake,
} from "../services/retail/factorySackIntakeLink";
import { sackConfirmationEnabled } from "../services/retail/confirm-sack-intake/confirmSackIntake";
import { sackSubmissionEnabled } from "../services/retail/planSackSubmission";
import { sackReversalEnabled } from "../services/retail/reverse-external-pending-sack/reverseExternalPendingSack";
import { defined } from "@shared/defined";
import { factoryLinkInput, createInput, discardInput } from "./retailSackIntakeRouteSchemas";
import { replyToPermissionContextError } from "../lib/permissionContextReply";

async function intakeCompany(req: Request, res: Response) {
  const companyId = await requireRetailCompany(req, res);
  if (!companyId) return null;
  const context = await getActiveCompanyPermissionContext(req);
  if (
    context.companyId !== companyId ||
    !hasRolePermission(context.role, "company.privileged") ||
    context.assignedLocationId !== null
  ) {
    res.status(403).json({ message: "Unrestricted Retail administrator access is required for sack intake" });
    return null;
  }
  return companyId;
}
function errorResponse(res: Response, error: unknown) {
  if (replyToPermissionContextError(res, error)) return;
  if (error instanceof SackCompanyAccessError) return res.status(403).json({ message: error.message });
  const message = getErrorMessage(error);
  return res.status(/already|changed|conflict/i.test(message) ? 409 : 400).json({ message });
}

type SackHandler = (req: Request, res: Response, companyId: number) => Promise<unknown>;
export function sackRoute(handler: SackHandler) {
  return async (req: Request, res: Response) => {
    try {
      const companyId = await intakeCompany(req, res);
      if (companyId) await handler(req, res, companyId);
    } catch (error) {
      if (!res.headersSent && !res.destroyed) errorResponse(res, error);
    }
  };
}

export function registerSackSourceLookup(app: Express) {
  app.get(
    "/api/retail/sack-intake",
    requireAuth,
    requireNonPOS,
    sackRoute(async (req, res, companyId) => {
      res.set("Cache-Control", "private, no-store");
      return res.json(await listSackIntakes(companyId, req.query));
    })
  );
  app.get(
    "/api/retail/sack-intake/reservations",
    requireAuth,
    requireNonPOS,
    sackRoute(async (req, res, companyId) => {
      res.set("Cache-Control", "private, no-store");
      return res.json(await listFactorySackReservations(companyId));
    })
  );
  app.get(
    "/api/retail/sack-intake/factory-candidates",
    requireAuth,
    requireNonPOS,
    sackRoute(async (req, res, companyId) => {
      res.set("Cache-Control", "private, no-store");
      if (req.query.date !== undefined) {
        return res.json(await findInvoiceProductionCosts(companyId, req.query));
      }
      return res.json(await findFactorySackCandidates(companyId, findFactorySackSchema.parse(req.query)));
    })
  );
  app.post(
    "/api/retail/sack-intake/factory-link",
    requireAuth,
    requireNonPOS,
    validateRequest(factoryLinkInput),
    sackRoute(async (req, res, companyId) => {
      return res.json(await linkFactorySackForIntake(companyId, req.body));
    })
  );
}
export function registerSackDraftRoutes(app: Express) {
  app.get(
    "/api/retail/sack-intake/:id",
    requireAuth,
    requireNonPOS,
    sackRoute(async (req, res, companyId) => {
      const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).parse(req.params.id);
      const record = await getSackIntake(companyId, id);
      if (!record) return res.status(404).json({ message: "Sack intake not found" });
      res.set("Cache-Control", "private, no-store");
      const context = await getActiveCompanyPermissionContext(req);
      const canPost = await hasCompanyFeaturePermissions(req, ["mod_accounting", "act_create_voucher"]);
      return res.json({
        ...record,
        confirmationAvailable: canPost && sackConfirmationEnabled(),
        submissionAvailable: canPost && sackSubmissionEnabled(),
        reversalAvailable:
          canPost && hasRolePermission(context.role, "company.owner_or_developer") && sackReversalEnabled(),
      });
    })
  );
  app.post(
    "/api/retail/sack-intake",
    requireAuth,
    requireNonPOS,
    validateRequest(createInput),
    sackRoute(async (req, res, companyId) => {
      if (req.body.sourceType === "external_invoice") {
        if (!sackConfirmationEnabled()) {
          return res.status(409).json({ message: "Financial sack confirmation is disabled" });
        }
        if (!(await hasCompanyFeaturePermissions(req, ["mod_accounting", "act_create_voucher"]))) {
          return res.status(403).json({ message: "Voucher posting permission is required for invoice sack imports" });
        }
      }
      const result =
        req.body.sourceType === "external_invoice"
          ? await saveSackInvoiceBatch(companyId, defined(req.user, "authenticated user").id, req.body)
          : await saveSackIntakeDraft(companyId, defined(req.user, "authenticated user").id, req.body);
      return res.status(result.replayed ? 200 : 201).json(result);
    })
  );
  app.post(
    "/api/retail/sack-intake/:id/discard",
    requireAuth,
    requireNonPOS,
    validateRequest(discardInput),
    sackRoute(async (req, res, companyId) => {
      return res.json(
        await discardSackIntakeDraft(
          companyId,
          Number(req.params.id),
          defined(req.user, "authenticated user").id,
          req.body
        )
      );
    })
  );
}
