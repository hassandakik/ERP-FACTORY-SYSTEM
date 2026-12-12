// Extracted from ./registerBaleCrudRoutes.ts
import { z } from "zod";
import { insertBaleSchema } from "@shared/schema";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../lib/validateRequest";

const baleIdParams = z.strictObject({ id: stringParam });

const numberOrString = z.union([z.number(), z.string()]);

// The handlers still run insertBaleSchema.parse with the session's companyId.
const baleCreateBody = insertBaleSchema.omit({ companyId: true }).strict();

export const createBaleInput = { query: emptyQuery, body: baleCreateBody } satisfies RequestSchemas;

// The PATCH writes whatever columns it is given (no enum checks), so the types
// follow the bale columns rather than insertBaleSchema.
export const updateBaleInput = {
  params: baleIdParams,
  query: emptyQuery,
  body: z.strictObject({
    // Stripped by the handler; the body company-scope middleware checks it first.
    companyId: z.unknown().optional(),
    containerId: z.number().nullable().optional(),
    barcode: z.string().optional(),
    category: z.string().optional(),
    grade: z.string().optional(),
    origin: z.string().optional(),
    weight: numberOrString.optional(),
    datePressed: z.string().optional(),
    price: numberOrString.nullable().optional(),
    currency: z.string().nullable().optional(),
    customerId: z.number().nullable().optional(),
    soldDate: z.null().optional(),
    status: z.string().optional(),
  }),
} satisfies RequestSchemas;

export const deleteBaleInput = { params: baleIdParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export const importBalesInput = {
  query: emptyQuery,
  body: z.strictObject({ bales: z.array(baleCreateBody).optional() }),
} satisfies RequestSchemas;

export const priceImportPreviewInput = {
  query: emptyQuery,
  body: z.strictObject({
    rows: z
      .array(
        z.strictObject({ barcode: numberOrString.nullable().optional(), price: numberOrString.nullable().optional() })
      )
      .optional(),
  }),
} satisfies RequestSchemas;

export const priceImportApplyInput = {
  query: emptyQuery,
  body: z.strictObject({
    rows: z.array(z.strictObject({ id: numberOrString, price: numberOrString })).optional(),
  }),
} satisfies RequestSchemas;

// Module-level bwip-js cache — loaded once on first barcode request, then reused.
// This avoids the cold-start latency of re-importing the library on every request.
export type BwipJsModule = typeof import("bwip-js");

export class LabelPrintRequestError extends Error {}
