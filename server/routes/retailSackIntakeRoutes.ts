import { writeWorkbookToResponse } from "../excelHelper";
import { buildRetailSackLocationWorkbook } from "../services/retail/retailSackLocationWorkbook";
import { registerRetailSackProfitabilityRoutes } from "./retailSackProfitabilityRoutes";
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { saveSackInvoiceBatch, sackInvoiceBatchSchema } from "../services/retail/saveSackInvoiceBatch";
import { requireAuth, requireNonPOS } from "../auth";
import { SackCompanyAccessError } from "../services/retail/sackCompanyPermissions";
import { hasCompanyFeaturePermissions } from "../lib/permissionMiddleware";
import {
  ActiveCompanyPermissionContextError,
  getActiveCompanyPermissionContext,
} from "../services/security/activeCompanyPermissionContext";
import { requireRetailCompany } from "./retailCompanyGuard";
import { emptyQuery, validateRequest, type RequestSchemas } from "../lib/validateRequest";
import { getErrorMessage } from "../lib/httpHandlers";
import {
  getSackIntake,
  listFactorySackReservations,
  listSackIntakes,
  saveSackIntakeDraft,
  sackIntakeDraftSchema,
  discardSackIntakeSchema,
  discardSackIntakeDraft,
} from "../services/retail/retailSackIntakeDraft";

import {
  findFactorySackCandidates,
  findFactorySackSchema,
  linkFactorySackForIntake,
  linkFactorySackSchema,
} from "../services/retail/factorySackIntakeLink";

import {
  confirmSackIntake,
  confirmSackIntakeSchema,
  sackConfirmationEnabled,
} from "../services/retail/confirm-sack-intake/confirmSackIntake";

import { changeSackContents, sackContentChangeSchema } from "../services/retail/change-sack-contents/changeSackContents";

import {
  previewSackSubmission,
  sackSubmissionEnabled,
  submitSackInputSchema,
} from "../services/retail/planSackSubmission";
import { submitPendingSack } from "../services/retail/submitPendingSack";

import {
  readSackLocationInventory,
  listSackInventoryOptions,
  sackLocationQuerySchema,
} from "../services/retail/readSackLocationInventory";

import {
  offloadSubmittedSacks,
  sackBulkOffloadSchema,
  sackOffloadEnabled,
} from "../services/retail/offloadSubmittedSack";
import { previewSackOffload, listSackOffloadHistory } from "../services/retail/readSackOffload";

import {
  reverseExternalPendingSack,
  reversePendingSackSchema,
  sackReversalEnabled,
} from "../services/retail/reverse-external-pending-sack/reverseExternalPendingSack";
import { readFactorySackTripForIntake } from "../services/retail/readFactorySackTripReconciliation";

import {
  confirmFactorySackPayment,
  reverseFactorySackPayment,
  confirmFactorySackPaymentSchema,
  reverseFactorySackPaymentSchema,
} from "../services/retail/factorySackSettlement";
import {
  previewFactorySackTripCorrection,
  reverseFactorySackTrip,
  reverseFactorySackTripSchema,
} from "../services/retail/reverse-sack-trip/reverseFactorySackTrip";
const routeId = z.coerce.number().int().positive().max(2147483647);
const sackParams = z.strictObject({ id: routeId });
const paymentInput = {
  params: sackParams,
  query: emptyQuery,
  body: confirmFactorySackPaymentSchema,
} satisfies RequestSchemas;
const paymentReversalInput = {
  params: sackParams.extend({ paymentId: routeId }),
  query: emptyQuery,
  body: reverseFactorySackPaymentSchema,
} satisfies RequestSchemas;
const correctionReviewInput = { params: sackParams, query: emptyQuery } satisfies RequestSchemas;
const correctionInput = {
  params: sackParams,
  query: emptyQuery,
  body: reverseFactorySackTripSchema,
} satisfies RequestSchemas;
const reverseSackInput = {
  params: z.strictObject({ id: z.coerce.number().int().positive().max(2147483647) }),
  query: emptyQuery,
  body: reversePendingSackSchema,
} satisfies RequestSchemas;
const offloadInput = { query: emptyQuery, body: sackBulkOffloadSchema } satisfies RequestSchemas;
const submissionInput = {
  params: z.strictObject({ id: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER) }),
  query: emptyQuery,
  body: submitSackInputSchema,
} satisfies RequestSchemas;
const contentsInput = {
  params: z.strictObject({ id: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER) }),
  query: emptyQuery,
  body: sackContentChangeSchema,
} satisfies RequestSchemas;
const confirmInput = {
  params: z.strictObject({ id: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER) }),
  query: emptyQuery,
  body: confirmSackIntakeSchema,
} satisfies RequestSchemas;
const factoryLinkInput = { query: emptyQuery, body: linkFactorySackSchema } satisfies RequestSchemas;
const createInput = { query: emptyQuery, body: z.union([sackIntakeDraftSchema, sackInvoiceBatchSchema]) } satisfies RequestSchemas;
const discardInput = {
  params: z.strictObject({ id: z.coerce.number().int().positive() }),
  query: emptyQuery,
  body: discardSackIntakeSchema,
} satisfies RequestSchemas;
async function intakeCompany(req: Request, res: Response) {
  const companyId = await requireRetailCompany(req, res);
  if (!companyId) return null;
  const context = await getActiveCompanyPermissionContext(req);
  if (
    context.companyId !== companyId ||
    !["Owner", "Admin", "Developer"].includes(context.role) ||
    context.assignedLocationId !== null
  ) {
    res.status(403).json({ message: "Unrestricted Retail administrator access is required for sack intake" });
    return null;
  }
  return companyId;
}
function errorResponse(res: Response, error: unknown) {
  if (error instanceof ActiveCompanyPermissionContextError) {
    return res.status(error.status).json({ code: error.code, message: error.message });
  }
  if (error instanceof SackCompanyAccessError) return res.status(403).json({ message: error.message });
  const message = getErrorMessage(error);
  return res.status(/already|changed|conflict/i.test(message) ? 409 : 400).json({ message });
}

type SackHandler = (req: Request, res: Response, companyId: number) => Promise<unknown>;
function sackRoute(handler: SackHandler) {
  return async (req: Request, res: Response) => {
    try {
      const companyId = await intakeCompany(req, res);
      if (companyId) await handler(req, res, companyId);
    } catch (error) {
      if (!res.headersSent && !res.destroyed) errorResponse(res, error);
    }
  };
}

function registerSackSourceLookup(app: Express) {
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
function registerSackDraftRoutes(app: Express) {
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
        reversalAvailable: canPost && ["Owner", "Developer"].includes(context.role) && sackReversalEnabled(),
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
      const result = req.body.sourceType === "external_invoice"
        ? await saveSackInvoiceBatch(companyId, String(req.user!.id), req.body)
        : await saveSackIntakeDraft(companyId, String(req.user!.id), req.body);
      return res.status(result.replayed ? 200 : 201).json(result);
    })
  );
  app.post(
    "/api/retail/sack-intake/:id/discard",
    requireAuth,
    requireNonPOS,
    validateRequest(discardInput),
    sackRoute(async (req, res, companyId) => {
      return res.json(await discardSackIntakeDraft(companyId, Number(req.params.id), String(req.user!.id), req.body));
    })
  );
}
function registerSackReceiptRoutes(app: Express) {
  app.post(
    "/api/retail/sack-intake/:id/confirm",
    requireAuth,
    requireNonPOS,
    validateRequest(confirmInput),
    sackRoute(async (req, res, companyId) => {
      if (!sackConfirmationEnabled())
        return res
          .status(409)
          .json({ message: "Financial sack confirmation is disabled pending accounting integration verification" });
      const result = await confirmSackIntake(
        companyId,
        Number(req.params.id),
        { userId: String(req.user!.id), username: req.user?.username },
        req.body
      );
      return res.status(result.replayed ? 200 : 201).json(result);
    })
  );
  app.post(
    "/api/retail/sack-intake/:id/contents",
    requireAuth,
    requireNonPOS,
    validateRequest(contentsInput),
    sackRoute(async (req, res, companyId) => {
      return res.json(await changeSackContents(companyId, Number(req.params.id), String(req.user!.id), req.body));
    })
  );
  app.get(
    "/api/retail/sack-intake/:id/allocation",
    requireAuth,
    requireNonPOS,
    sackRoute(async (req, res, companyId) => {
      const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).parse(req.params.id);
      res.set("Cache-Control", "private, no-store");
      return res.json(await previewSackSubmission(companyId, id));
    })
  );
}
function registerSackPayments(app: Express) {
  app.get(
    "/api/retail/sack-intake/:id/factory-reconciliation",
    requireAuth,
    requireNonPOS,
    sackRoute(async (req, res, companyId) => {
      const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
      emptyQuery.parse(req.query);
      res.set("Cache-Control", "private, no-store");
      return res.json(await readFactorySackTripForIntake(companyId, id));
    })
  );
  app.post(
    "/api/retail/sack-intake/:id/factory-payment",
    requireAuth,
    requireNonPOS,
    validateRequest(paymentInput),
    sackRoute(async (req, res, companyId) => {
      res.set("Cache-Control", "private, no-store");
      const result = await confirmFactorySackPayment(companyId, Number(req.params.id), req.body);
      return res.status(result.replayed ? 200 : 201).json(result);
    })
  );
  app.post(
    "/api/retail/sack-intake/:id/factory-payment/:paymentId/reverse",
    requireAuth,
    requireNonPOS,
    validateRequest(paymentReversalInput),
    sackRoute(async (req, res, companyId) => {
      res.set("Cache-Control", "private, no-store");
      const result = await reverseFactorySackPayment(
        companyId,
        Number(req.params.id),
        Number(req.params.paymentId),
        req.body
      );
      return res.status(result.replayed ? 200 : 201).json(result);
    })
  );
}
function registerSackFactoryCorrections(app: Express) {
  app.get(
    "/api/retail/sack-intake/:id/factory-correction",
    requireAuth,
    requireNonPOS,
    validateRequest(correctionReviewInput),
    sackRoute(async (req, res, companyId) => {
      res.set("Cache-Control", "private, no-store");
      const result = await previewFactorySackTripCorrection(companyId, Number(req.params.id));
      return res.json(result);
    })
  );
  app.post(
    "/api/retail/sack-intake/:id/factory-correction",
    requireAuth,
    requireNonPOS,
    validateRequest(correctionInput),
    sackRoute(async (req, res, companyId) => {
      res.set("Cache-Control", "private, no-store");
      const result = await reverseFactorySackTrip(companyId, Number(req.params.id), req.body);
      return res.status(result.replayed ? 200 : 201).json(result);
    })
  );
}
function registerSackSubmission(app: Express) {
  app.post(
    "/api/retail/sack-intake/:id/submit",
    requireAuth,
    requireNonPOS,
    validateRequest(submissionInput),
    sackRoute(async (req, res, companyId) => {
      if (!sackSubmissionEnabled())
        return res.status(409).json({
          message:
            "Sack submission is disabled until receiving-stock protections and accounting verification are complete",
        });
      const input = submitSackInputSchema.parse(req.body);
      const result = await submitPendingSack(
        companyId,
        Number(req.params.id),
        input.expectedVersion,
        { userId: String(req.user!.id), username: req.user?.username },
        input.allocationFingerprint
      );
      return res.status(result.replayed ? 200 : 201).json(result);
    })
  );
}
function registerSackLocationInventory(app: Express) {
  app.get(
    "/api/retail/sack-location-inventory",
    requireAuth,
    requireNonPOS,
    sackRoute(async (req, res, companyId) => {
      res.set("Cache-Control", "private, no-store");
      return res.json(await readSackLocationInventory(companyId, req.query));
    })
  );
  app.get(
    "/api/retail/sack-location-inventory/export",
    requireAuth,
    requireNonPOS,
    validateRequest({ query: sackLocationQuerySchema }),
    sackRoute(async (req, res, companyId) => {
      const inventory = await readSackLocationInventory(companyId, req.query, { exportAll: true });
      const labels: Record<string, string> = {
        sackIds: "Sack IDs",
        sackId: "Sack ID",
        locationId: "Location ID",
        supplierId: "Supplier ID",
        sackReference: "Sack reference",
        status: "Stock status",
        search: "Search",
        category: "Category",
        brand: "Brand",
        size: "Size",
        color: "Color",
      };
      const filters = Object.entries({ ...req.query, status: req.query.status ?? "remaining" })
        .filter(([k]) => labels[k])
        .map(([key, value]) => ({ label: labels[key], value: String(value) }));
      const workbook = buildRetailSackLocationWorkbook(inventory, { ...inventory.exportScope, filters });
      await writeWorkbookToResponse(
        workbook,
        res,
        `sack-location-inventory-${companyId}-${inventory.asOf.slice(0, 10)}.xlsx`
      );
    })
  );
  app.get(
    "/api/retail/sack-location-inventory/options",
    requireAuth,
    requireNonPOS,
    sackRoute(async (req, res, companyId) => {
      res.set("Cache-Control", "private, no-store");
      return res.json(await listSackInventoryOptions(companyId, req.query));
    })
  );
}
function registerSackMovementRoutes(app: Express) {
  app.get(
    "/api/retail/sack-offload/preview",
    requireAuth,
    requireNonPOS,
    sackRoute(async (req, res, companyId) => {
      res.set("Cache-Control", "private, no-store");
      return res.json(await previewSackOffload(companyId, req.query));
    })
  );
  app.get(
    "/api/retail/sack-intake/:id/offloads",
    requireAuth,
    requireNonPOS,
    sackRoute(async (req, res, companyId) => {
      const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
      res.set("Cache-Control", "private, no-store");
      return res.json(await listSackOffloadHistory(companyId, id, req.query));
    })
  );
  app.post(
    "/api/retail/sack-offload",
    requireAuth,
    requireNonPOS,
    validateRequest(offloadInput),
    sackRoute(async (req, res, companyId) => {
      if (!sackOffloadEnabled())
        return res
          .status(409)
          .json({ message: "Sack offload is disabled pending complete stock-writer and accounting verification" });
      const result = await offloadSubmittedSacks(companyId, req.body, {
        userId: String(req.user!.id),
        username: req.user?.username,
      });
      return res.status(result.replayed ? 200 : 201).json(result);
    })
  );
}
function registerSackReversal(app: Express) {
  app.post(
    "/api/retail/sack-intake/:id/reverse",
    requireAuth,
    requireNonPOS,
    validateRequest(reverseSackInput),
    sackRoute(async (req, res, companyId) => {
      if (!sackReversalEnabled())
        return res
          .status(409)
          .json({ message: "Sack reversal is disabled pending accounting integration verification" });
      const context = await getActiveCompanyPermissionContext(req);
      if (!["Owner", "Developer"].includes(context.role))
        return res.status(403).json({ message: "Owner approval is required for financial sack reversal" });
      const result = await reverseExternalPendingSack(companyId, Number(req.params.id), req.body, {
        userId: context.userId,
        username: req.user?.username,
      });
      return res.status(result.replayed ? 200 : 201).json(result);
    })
  );
}

export function registerRetailSackIntakeRoutes(app: Express) {
  registerSackSourceLookup(app);
  registerSackDraftRoutes(app);
  registerSackReceiptRoutes(app);
  registerSackPayments(app);
  registerSackFactoryCorrections(app);
  registerSackSubmission(app);
  registerSackLocationInventory(app);
  registerSackMovementRoutes(app);
  registerSackReversal(app);
  registerRetailSackProfitabilityRoutes(app);
}
