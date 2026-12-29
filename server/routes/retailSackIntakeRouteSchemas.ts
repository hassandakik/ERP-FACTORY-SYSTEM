import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../lib/validateRequest";
import { sackInvoiceBatchSchema } from "../services/retail/saveSackInvoiceBatch";
import { sackIntakeDraftSchema, discardSackIntakeSchema } from "../services/retail/retailSackIntakeDraft";
import { linkFactorySackSchema } from "../services/retail/factorySackIntakeLink";
import { confirmSackIntakeSchema } from "../services/retail/confirm-sack-intake/confirmSackIntake";
import { sackContentChangeSchema } from "../services/retail/change-sack-contents/changeSackContents";
import { submitSackInputSchema } from "../services/retail/planSackSubmission";
import { sackBulkOffloadSchema } from "../services/retail/offloadSubmittedSack";
import { restorePendingSackSchema } from "../services/retail/reverse-external-pending-sack/restoreExternalSackReceipt";
import { reversePendingSackSchema } from "../services/retail/reverse-external-pending-sack/reverseExternalPendingSack";
import {
  confirmFactorySackPaymentSchema,
  reverseFactorySackPaymentSchema,
} from "../services/retail/factorySackSettlement";
import { reverseFactorySackTripSchema } from "../services/retail/reverse-sack-trip/reverseFactorySackTrip";

const routeId = z.coerce.number().int().positive().max(2147483647);
const sackParams = z.strictObject({ id: routeId });
export const paymentInput = {
  params: sackParams,
  query: emptyQuery,
  body: confirmFactorySackPaymentSchema,
} satisfies RequestSchemas;
export const paymentReversalInput = {
  params: sackParams.extend({ paymentId: routeId }),
  query: emptyQuery,
  body: reverseFactorySackPaymentSchema,
} satisfies RequestSchemas;
export const correctionReviewInput = { params: sackParams, query: emptyQuery } satisfies RequestSchemas;
export const correctionInput = {
  params: sackParams,
  query: emptyQuery,
  body: reverseFactorySackTripSchema,
} satisfies RequestSchemas;
export const reverseSackInput = {
  params: z.strictObject({ id: z.coerce.number().int().positive().max(2147483647) }),
  query: emptyQuery,
  body: z.union([reversePendingSackSchema, restorePendingSackSchema]),
} satisfies RequestSchemas;
export const offloadInput = { query: emptyQuery, body: sackBulkOffloadSchema } satisfies RequestSchemas;
export const submissionInput = {
  params: z.strictObject({ id: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER) }),
  query: emptyQuery,
  body: submitSackInputSchema,
} satisfies RequestSchemas;
export const contentsInput = {
  params: z.strictObject({ id: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER) }),
  query: emptyQuery,
  body: sackContentChangeSchema,
} satisfies RequestSchemas;
export const confirmInput = {
  params: z.strictObject({ id: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER) }),
  query: emptyQuery,
  body: confirmSackIntakeSchema,
} satisfies RequestSchemas;
export const factoryLinkInput = { query: emptyQuery, body: linkFactorySackSchema } satisfies RequestSchemas;
export const createInput = {
  query: emptyQuery,
  body: z.union([sackIntakeDraftSchema, sackInvoiceBatchSchema]),
} satisfies RequestSchemas;
export const discardInput = {
  params: z.strictObject({ id: z.coerce.number().int().positive() }),
  query: emptyQuery,
  body: discardSackIntakeSchema,
} satisfies RequestSchemas;
