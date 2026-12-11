// Extracted from ./immutableStockTransferRevisionRoutes.ts
import { z } from "zod";
import { emptyBody, emptyQuery, positiveIntParam, stringParam, type RequestSchemas } from "../../lib/validateRequest";

const revisionItemSchema = z.object({
  stockItemId: z.coerce.number().int().positive(),
  stockItemName: z.string().min(1),
  sourceLocationId: z.coerce.number().int().positive(),
  sourceLocationName: z.string().optional().nullable(),
  originalQuantity: z.coerce.number().nonnegative(),
  newQuantity: z.coerce.number().nonnegative(),
  delta: z.coerce.number().optional(),
});

export const revisionSchema = z.object({
  note: z.string().optional().nullable(),
  optional: z.boolean().optional().default(false),
  items: z.array(revisionItemSchema).min(1),
});

export const rejectionSchema = z.object({ reason: z.string().trim().max(1000).optional().nullable() });

// The handlers still parse (and coerce) with the schemas above; these reject unknown fields first.
const revisionIdParams = z.strictObject({ id: positiveIntParam });

export const createRevisionInput = {
  params: z.strictObject({ transferId: positiveIntParam }),
  query: emptyQuery,
  body: revisionSchema.extend({ items: z.array(revisionItemSchema.strict()).min(1) }).strict(),
} satisfies RequestSchemas;

export const approveRevisionInput = {
  params: revisionIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export const rejectRevisionInput = {
  params: revisionIdParams,
  query: emptyQuery,
  body: z.union([z.undefined(), rejectionSchema.strict()]),
} satisfies RequestSchemas;

// Revisions are immutable: these two answer 409 whatever they are sent.
const immutableRevisionParams = z.strictObject({ id: stringParam });

export const setRevisionOptionalInput = {
  params: immutableRevisionParams,
  query: emptyQuery,
  // sent by client/src/pages/stock-transfer-order/RevisionHistoryPanel.tsx; not used
  body: z.union([z.undefined(), z.strictObject({ optional: z.unknown().optional() })]),
} satisfies RequestSchemas;

export const deleteRevisionInput = {
  params: immutableRevisionParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;
