// Extracted from ./freightRoutes.ts
import { z } from "zod";
import { emptyQuery, stringParam, type RequestSchemas } from "../../../lib/validateRequest";

// Every field is optional: the handler falls back to a default for each one.
export const addFreightInput = {
  params: z.strictObject({ containerId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    vendorName: z.string().nullable().optional(),
    vendorSupplierId: z.union([z.number(), z.string()]).nullable().optional(),
    freightAmount: z.union([z.string(), z.number()]).nullable().optional(),
    currency: z.string().nullable().optional(),
    dueDate: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
    txDate: z.string().optional(),
  }),
} satisfies RequestSchemas;

export const deleteFreightInput = {
  params: z.strictObject({ containerId: stringParam, freightId: stringParam }),
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ txDate: z.string().optional() })]),
} satisfies RequestSchemas;

export const addFreightPaymentInput = {
  params: z.strictObject({ freightId: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    paymentDate: z.string(),
    amount: z.union([z.string(), z.number()]),
    method: z.string().nullable().optional(),
    reference: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

export const deleteFreightPaymentInput = {
  params: z.strictObject({ freightId: stringParam, paymentId: stringParam }),
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ txDate: z.string().optional() })]),
} satisfies RequestSchemas;
