import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireNonPOS } from "../../auth";
import { requireActionAccess } from "../../lib/permissionMiddleware";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { saveDraftTransferRevision } from "../../services/inventory/stock-transfer-charges/draftTransferRevision";
import { sendError, userId } from "./immutableStockTransferRevisionRoutesHelpers";
import { createRevisionInput } from "./immutableStockTransferRevisionRoutesParts";
import { recordApprovedRevision, recordCreatedRevision, requestedRevisionItems } from "./stockTransferRevisionRecords";

// The general approval service combines all pending submissions. A direct
// draft edit must never approve or supersede someone else's changes.
const draftInput = {
  ...createRevisionInput,
  body: createRevisionInput.body.omit({ optional: true }).extend({
    voucherId: z.number().int().positive(),
    chargeRevision: z.number().int().positive(),
    destinationLocationId: z.number().int().positive(),
    voucherDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
};

export function registerDraftStockTransferRevisionRoute(app: Express) {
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
          body: parsed,
        } = validatedInput(req, draftInput);
        const actorId = userId(req);
        if (!actorId) return res.status(401).json({ message: "User session is required" });
        const result = await saveDraftTransferRevision(
          { ...parsed, companyId, transferId, userId: actorId, items: requestedRevisionItems(parsed.items) },
          {
            created: recordCreatedRevision(req, companyId, {
              note: parsed.note,
              pending: true,
              sourceLocationIdLimit: null,
              items: parsed.items,
            }),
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
