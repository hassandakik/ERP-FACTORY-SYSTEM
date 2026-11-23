// Extracted from ./payments.ts
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../../../lib/validateRequest";

// Field types follow insertFactorySupplierPaymentSchema, which the handler
// still parses; keys are in the order the client sends them, because the
// parsed body feeds the idempotency fingerprint. clientRequestId is the
// idempotency key (resolveFinancialOperationKey).
export const createSupplierPaymentInput = {
  query: emptyQuery,
  body: z.strictObject({
    supplierId: z.number(),
    date: z.string(),
    amount: z.string(),
    currencyCode: z.string().optional(),
    fxRateToUsd: z.string().optional(),
    amountUsd: z.string(),
    paidFromAccountId: z.number().nullable().optional(),
    notes: z.string().nullable().optional(),
    effectiveDate: z.string().nullable().optional(),
    clientRequestId: z.string().optional(),
  }),
} satisfies RequestSchemas;

export const deleteSupplierPaymentInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;
