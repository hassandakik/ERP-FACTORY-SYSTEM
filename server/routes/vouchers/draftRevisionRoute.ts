import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireNonPOS } from "../../auth";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { requireActionAccess } from "../../lib/permissionMiddleware";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { saveDraftRevision } from "../../services/immutable-stock-transfer-revision-lifecycle/saveDraftRevision";
import { sendError, userId } from "./immutableStockTransferRevisionRoutesHelpers";
import { createRevisionInput } from "./immutableStockTransferRevisionRoutesParts";
import { recordApprovedRevision, recordCreatedRevision, revisionLines } from "./revisionRecords";

const draftInput = {
  ...createRevisionInput,
  body: createRevisionInput.body.omit({ optional: true }).extend({
    voucherId: z.number().int().positive(),
    chargeRevision: z.number().int().positive(),
    destinationLocationId: z.number().int().positive(),
    voucherDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
};

export function registerDraftRevisionRoute(app: Express) {
  app.post(
    "/api/stock-transfers/:transferId/draft-revisions",
    requireAuth,
    requireNonPOS,
    requireActionAccess("act_transfer_stock"),
    validateRequest(draftInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const {
          params: { transferId },
          body: { note, items, ...shown },
        } = validatedInput(req, draftInput);
        const actorId = userId(req);
        if (!actorId) return res.status(401).json({ message: "User session is required" });
        const result = await saveDraftRevision(
          { companyId, transferId, userId: actorId, note, items: revisionLines(items) },
          shown,
          {
            created: recordCreatedRevision(req, companyId, { note, pending: true, sourceLocationIdLimit: null, items }),
            approved: (revisionId) => recordApprovedRevision(req, companyId, revisionId),
          }
        );
        return res.status(201).json({ success: true, ...result });
      } catch (error) {
        return sendError(res, error, "Save draft revision");
      }
    }
  );
}
