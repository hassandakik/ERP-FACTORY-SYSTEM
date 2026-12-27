/**
 * importRoutes: SilentTransfer endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { z } from "zod";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth, requireNonPOS } from "../../auth";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { allStockItemsOwned, ownLocationIds } from "../../services/helpers/companyOwnership";
import { sendBaleMirrorMovementRefusal } from "../../services/accounting/perpetualInventory/cutoverRefusal";
import { applySilentTransfer } from "../../services/inventory/silentTransferService";
import { registerSilentTransferUploadRoutes } from "./registerSilentTransferUploadRoutes";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

/** The handlers read ids with parseInt and amounts with parseMoneyInput. */
const numberOrString = z.union([z.number(), z.string()]);
/** Sent by client/src/pages/settings/datatoolstab/SilentTransferDialog.tsx (the parse result echoed back); not used. */
const echoedParseField = z.unknown().optional();

const silentTransferApplyInput = {
  query: emptyQuery,
  body: z.strictObject({
    sourceLocationId: numberOrString.nullable().optional(),
    destinationLocationId: numberOrString.nullable().optional(),
    items: z
      .array(
        z.strictObject({
          stockItemId: numberOrString.nullable().optional(),
          quantity: numberOrString.nullable().optional(),
          averageRate: numberOrString.nullable().optional(),
          rowNum: echoedParseField,
          barcode: echoedParseField,
          stockItemName: echoedParseField,
          uom: echoedParseField,
          currentStock: echoedParseField,
          afterTransfer: echoedParseField,
          warnReason: echoedParseField,
        })
      )
      .optional(),
  }),
} satisfies RequestSchemas;

export function registerSilentTransferRoutes(app: Express) {
  registerSilentTransferUploadRoutes(app);

  // Apply the silent transfer — directly updates inventory, no voucher created
  app.post(
    "/api/inventory/silent-transfer/apply",
    requireAuth,
    requireNonPOS,
    validateRequest(silentTransferApplyInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);

        const { sourceLocationId, destinationLocationId, items } = req.body;
        if (!sourceLocationId || !destinationLocationId || !Array.isArray(items) || items.length === 0) {
          return res.status(400).json({ message: "Missing required fields" });
        }

        const srcId = parseInt(sourceLocationId);
        const dstId = parseInt(destinationLocationId);
        if (srcId === dstId) return res.status(400).json({ message: "Source and destination must be different" });

        const owned = await ownLocationIds(companyId, [srcId, dstId]);
        if (!owned.has(srcId)) return res.status(400).json({ message: "Source location not found" });
        if (!owned.has(dstId)) return res.status(400).json({ message: "Destination location not found" });

        // Every stock item must belong to the company before anything moves.
        if (
          !(await allStockItemsOwned(
            companyId,
            items.map((item: { stockItemId?: unknown }) => item?.stockItemId)
          ))
        ) {
          return res.status(400).json({ message: "Stock item not found" });
        }

        const { itemsTransferred } = await applySilentTransfer({
          companyId,
          sourceLocationId: srcId,
          destinationLocationId: dstId,
          items,
        });

        res.json({ success: true, itemsTransferred });
      } catch (err: unknown) {
        if (sendBaleMirrorMovementRefusal(res, err)) return;
        logger.error("Silent transfer apply error:", { error: err });
        sendHttpError(res, err);
      }
    }
  );
}
