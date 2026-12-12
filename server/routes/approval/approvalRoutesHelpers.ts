// Extracted from ./approvalRoutes.ts
import { z } from "zod";
import { emptyBody, emptyQuery, stringIdParams, type RequestSchemas } from "../../lib/validateRequest";

// The handler keeps its "actionType is required" check; ids are parsed with parseInt as before.
const numberish = z.union([z.number(), z.string()]);

export const createApprovalInput = {
  query: emptyQuery,
  body: z.strictObject({
    actionType: z.string().optional(),
    targetTable: z.string().nullable().optional(),
    targetRecordId: numberish.nullable().optional(),
    targetIdentifier: z.string().nullable().optional(),
    // jsonb columns: any JSON value.
    payload: z.unknown().optional(),
    oldValue: z.unknown().optional(),
    newValue: z.unknown().optional(),
    amountValue: numberish.nullable().optional(),
  }),
} satisfies RequestSchemas;

export const reviewApprovalInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ reviewerNote: z.string().nullable().optional() })]),
} satisfies RequestSchemas;

export const approvalActionInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;
