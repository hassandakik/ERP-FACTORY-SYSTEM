import type { Express } from "express";
import { z } from "zod";
import { requireAuth, requireNonPOS } from "../../auth";
import { requireActionAccess } from "../../lib/permissionMiddleware";
import { validateRequest, validatedInput } from "../../lib/validateRequest";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import {
  approveImmutableStockTransferRevision,
  createImmutableStockTransferRevision,
} from "../../services/immutable-stock-transfer-revision-lifecycle/immutableStockTransferRevisionLifecycle";
import { withLockedDraftTransfer } from "../../services/immutable-stock-transfer-revision-lifecycle/lockedDraftTransfer";
import { sendError, userId } from "./immutableStockTransferRevisionRoutesHelpers";
import { createRevisionInput } from "./immutableStockTransferRevisionRoutesParts";
import { recordRevisionApproved, recordRevisionCreated, revisionInputItems } from "./stockTransferRevisionRecords";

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

/** Records and approves an edit of an optional transfer whose charges are still a draft, in one transaction. */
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
          body: parsed,
        } = validatedInput(req, draftInput);
        const actorId = userId(req);
        if (!actorId) return res.status(401).json({ message: "User session is required" });
        const draft = { companyId, transferId, ...parsed };
        const result = await withLockedDraftTransfer(draft, async (tx) => {
          const created = await createImmutableStockTransferRevision(
            {
              companyId,
              transferId,
              userId: actorId,
              note: parsed.note,
              pending: true,
              sourceLocationIdLimit: null,
              items: revisionInputItems(parsed.items),
            },
            recordRevisionCreated(req, companyId, { ...parsed, pending: true, sourceLocationIdLimit: null }),
            tx
          );
          return approveImmutableStockTransferRevision(
            companyId,
            created.revisionId,
            actorId,
            recordRevisionApproved(req, companyId, created.revisionId),
            tx
          );
        });
        return res.status(201).json({ success: true, ...result });
      } catch (error) {
        return sendError(res, error, "Save draft revision");
      }
    }
  );
}
