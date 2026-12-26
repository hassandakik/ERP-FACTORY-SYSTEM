// Extracted from ./finalized-returns.ts
import { z } from "zod";
import type { DbTransaction } from "../../../../db";
import { emptyQuery, type RequestSchemas } from "../../../../lib/validateRequest";
import { perKgRatesChangedTx } from "../../../../services/factory/customer-orders/perKgRateDrift";

// FactoryFinalizedSaleReturns.tsx and FinalizedSaleReturnImport.tsx send these;
// the handler keeps its own id, count, reason, confirmation and total checks.
const numberOrString = z.union([z.number(), z.string()]);

export const applyInput = {
  query: emptyQuery,
  body: z.strictObject({
    orderId: numberOrString.nullable().optional(),
    referenceCorrection: z
      .strictObject({
        action: z.enum(["add", "remove"]),
        reference: z.string().trim().min(1).max(100),
        unitPrice: z
          .string()
          .regex(/^\d{1,12}(?:\.\d{1,6})?$/)
          .optional(),
        expectedQty: z.number().int().positive(),
      })
      .optional(),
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

/** A finalized sale is not repriced when its proforma's per-kg rate or mode changed after invoicing. */
export async function assertPerKgRatesUnchangedTx(tx: DbTransaction, proformaId: number, oid: number) {
  if (await perKgRatesChangedTx(tx, proformaId, oid)) {
    fail("The finalized per-kg rate changed after invoicing. Restore the original rate or use a credit note");
  }
}
