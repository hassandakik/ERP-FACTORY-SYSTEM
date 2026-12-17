import { z } from "zod";
import { emptyQuery, stringIdParams, type RequestSchemas } from "../../../lib/validateRequest";
// The handler parses the id with parseId and keeps its own 400s.
export const restoreToStockInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({
    reason: z.string().optional(),
    recoverRecordOnly: z.boolean().optional(),
    legacyReconstruction: z
      .strictObject({
        locationId: z.number().int().positive(),
        weightKg: z.string().regex(/^\d{1,10}(\.\d{1,3})?$/),
        totalCost: z.string().regex(/^\d{1,10}(\.\d{1,7})?$/),
        stockEntryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        confirmedExistingStock: z.literal(true),
      })
      .optional(),
  }),
} satisfies RequestSchemas;
