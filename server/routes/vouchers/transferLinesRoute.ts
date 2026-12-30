import type { Express, Request, Response } from "express";
import { z } from "zod";
import { requireAuth } from "../../auth";
import { emptyQuery, idParams, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import {
  expectedVoucherVersion,
  readVoucherEditVersionForClient,
} from "../../services/accounting/voucher/voucherEditVersion";
import { transferConfirmation } from "../../services/inventory/stock-transfer-charges/reviewedSourceShortage";
import { saveStockTransferWithCapture } from "../../services/inventory/stockTransferWorkflowCapture";
import { DraftEditConflict, saveChargedDraft } from "../../services/stock-transfer-lifecycle/chargedDraftSave";
import { authorizeDraftEdit } from "./chargedDraftEdit";
import { sendError } from "./stockTransferLifecycleRoutesHelpers";

const lifecycleItemSchema = z.object({
  stockItemId: z.coerce.number().int().positive(),
  sourceLocationId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().positive(),
  rate: z.coerce.number().nonnegative().default(0),
});

const putSchema = z.object({
  destinationLocationId: z.coerce.number().int().positive(),
  notes: z.string().optional().default(""),
  items: z.array(lifecycleItemSchema).min(1),
  /** The editVersion the edit was made against; absent from older clients. */
  expectedVersion: z.string().optional(),
});

/** putSchema with unknown fields rejected; the handler still parses (and coerces) with putSchema. */
const putInput = {
  params: idParams,
  query: emptyQuery,
  body: putSchema.extend({ items: z.array(lifecycleItemSchema.strict()).min(1) }).strict(),
} satisfies RequestSchemas;

/** Saves the lines of a stock transfer. A transfer with draft charges keeps them. */
export function registerTransferLinesRoute(app: Express) {
  app.put(
    "/api/stock-transfers/:id",
    requireAuth,
    transferConfirmation,
    validateRequest(putInput),
    authorizeDraftEdit,
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const transferId = validatedInput(req, putInput).params.id;

        const parsed = putSchema.parse(req.body);
        // On the factory LAN server the edit is recorded for the cloud in the same transaction.
        const save = res.locals.chargedDraft ? saveChargedDraft : saveStockTransferWithCapture;
        const result = await save(req, {
          companyId,
          transferId,
          destinationLocationId: parsed.destinationLocationId,
          notes: parsed.notes,
          items: parsed.items,
          versionCheck: { expectedVersion: expectedVoucherVersion(parsed), route: "PUT /api/stock-transfers/:id" },
        });
        return res.json({
          transfer: {
            id: result.transferId,
            voucherId: result.voucherId,
            inventoryApplied: result.inventoryApplied,
          },
          items: result.items,
          lifecycle: result,
          editVersion: await readVoucherEditVersionForClient(result.voucherId, companyId),
        });
      } catch (error) {
        if (error instanceof z.ZodError) {
          return res.status(400).json({ message: "Invalid stock transfer data", errors: error.issues });
        }
        if (error instanceof DraftEditConflict) return res.status(409).json({ message: error.message });
        return sendError(res, error, "Update");
      }
    }
  );
}
