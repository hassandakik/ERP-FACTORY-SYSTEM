// Extracted from ./finalized-returns.ts
import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../../../lib/validateRequest";

// FactoryFinalizedSaleReturns.tsx and FinalizedSaleReturnImport.tsx send these;
// the handler keeps its own id, count, reason, confirmation and total checks.
const numberOrString = z.union([z.number(), z.string()]);

export const applyInput = {
  query: emptyQuery,
  body: z.strictObject({
    orderId: numberOrString.nullable().optional(),
    referenceCorrection: z.strictObject({
      action: z.enum(["add", "remove"]),
      reference: z.string().trim().min(1).max(100),
      unitPrice: z.string().regex(/^\d{1,12}(?:\.\d{1,6})?$/).optional(),
      expectedQty: z.number().int().positive(),
    }).optional(),
    baleIds: z.array(numberOrString).optional(),
    reason: z.string().nullable().optional(),
    confirmReturn: z.boolean().optional(),
    expectedTotal: numberOrString.nullable().optional(),
  }),
} satisfies RequestSchemas;

export class ReturnBlocked extends Error {}

export const fail = (reason: string): never => {
  throw new ReturnBlocked(reason);
};
