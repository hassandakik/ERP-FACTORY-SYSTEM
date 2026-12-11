// Extracted from ./stockTransferImportRoutes.ts
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

const idLike = z.union([z.number(), z.string()]).nullable().optional();

/**
 * Sent by client/src/pages/vouchers/stock-transfer-form/useStockTransferFormImportHandlers.ts, which posts back the
 * validate-multi-source items (stockTransferImportTypes.ts ValidatedStockTransferItem); not used: the server
 * re-derives names, stock and rates.
 */
const echoedValidationField = z.unknown().optional();

export const importMultiSourceInput = {
  query: emptyQuery,
  body: z.strictObject({
    destinationLocationId: idLike,
    transferDate: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
    items: z
      .array(
        z.strictObject({
          stockItemId: idLike,
          sourceLocationId: idLike,
          quantity: z.union([z.number(), z.string()]).nullable().optional(),
          // A row the validation step flagged; the handler refuses the import.
          error: z.unknown().optional(),
          rowNum: echoedValidationField,
          barcode: echoedValidationField,
          sourceLocation: echoedValidationField,
          stockItemName: echoedValidationField,
          stockItemUom: echoedValidationField,
          currentStock: echoedValidationField,
          remainingStock: echoedValidationField,
          averageRate: echoedValidationField,
          rate: echoedValidationField,
          warning: echoedValidationField,
        })
      )
      .nullable()
      .optional(),
  }),
} satisfies RequestSchemas;
