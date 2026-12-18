// Extracted from ./transfers.ts
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../../lib/validateRequest";

// Field types follow insertFactorySupplierFxTransferSchema, which the handler still parses.
export const createFxTransferInput = {
  query: emptyQuery,
  body: z.strictObject({
    fromSupplierId: z.number(),
    toSupplierId: z.number(),
    fromCurrencyCode: z.string(),
    fromAmount: z.string(),
    fxRateToUsd: z.string(),
    toAmountUsd: z.string(),
    date: z.string(),
    notes: z.string().nullable().optional(),
    sourceType: z.string().nullable().optional(),
    effectiveDate: z.string().nullable().optional(),
    clientRequestId: z.string().max(180).optional(),
  }),
} satisfies RequestSchemas;
