// Extracted from ./rawStockWriteRouteSchemas.ts
import { z } from "zod";
import { emptyQuery, idParams, type RequestSchemas } from "../../../lib/validateRequest";

/** Handlers parse these with parseMoneyInput/Number/parseInt: callers send numbers or numeric strings. */
export const looseNumber = z.union([z.number(), z.string()]);

export const optionalNumber = looseNumber.nullable().optional();

export const optionalText = z.string().nullable().optional();

/** Phase 5 request identity added by the client fetch guard. */
export const clientRequestId = z.string().optional();

export const createAdjustmentInput = {
  query: emptyQuery,
  body: z.strictObject({
    type: z.string().optional(),
    kg: optionalNumber,
    costPerKg: optionalNumber,
    currencyCode: optionalText,
    supplierId: optionalNumber,
    materialLabel: optionalText,
    notes: optionalText,
    reference: optionalText,
    date: optionalText,
    createVoucher: z.boolean().optional(),
    clientRequestId,
  }),
} satisfies RequestSchemas;

export const deductReceivedInput = {
  query: emptyQuery,
  body: z.strictObject({
    supplierId: optionalNumber,
    kg: optionalNumber,
    notes: optionalText,
    reference: optionalText,
    costPerKg: optionalNumber,
    currencyCode: optionalText,
    txDate: optionalText,
    clientRequestId,
  }),
} satisfies RequestSchemas;

export const createOpeningBalanceInput = {
  query: emptyQuery,
  body: z.strictObject({
    supplierName: z.union([z.string(), z.number()]).nullable().optional(),
    supplierId: optionalNumber,
    receivedKg: optionalNumber,
    costPerKg: optionalNumber,
    currencyCode: optionalText,
    fxRateToUsd: optionalNumber,
    notes: optionalText,
    commissionAmount: optionalNumber,
    commissionCurrencyCode: optionalText,
    commissionFxRateToUsd: optionalNumber,
    txDate: optionalText,
    clientRequestId,
  }),
} satisfies RequestSchemas;

export const updateOpeningBalanceInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({
    supplierId: optionalNumber,
    supplierName: z.union([z.string(), z.number()]).nullable().optional(),
    receivedKg: optionalNumber,
    costPerKg: optionalNumber,
    currencyCode: optionalText,
    fxRateToUsd: optionalNumber,
    notes: optionalText,
    commissionAmount: optionalNumber,
    commissionCurrencyCode: optionalText,
    commissionPersonName: optionalText,
    commissionNotes: optionalText,
    commissionFxRateToUsd: optionalNumber,
    rawStockId: z.unknown().optional(), // sent by client/src/pages/factory/factory-suppliers/useFactorySuppliersModelPart2.ts; not used
    clientRequestId,
  }),
} satisfies RequestSchemas;

/**
 * POST .../historical-replay/apply is registered four times; the first three
 * layers (phase 8 readiness, full-company scope, phase 6 guard) pass through
 * with next() and may rewrite supplierIds, forceSupplierIds,
 * includeCompletedBatches and includeFinalizedBales. This schema sits on the
 * terminal V4 handler and accepts everything those layers let through.
 */
export const historicalReplayApplyInput = {
  query: emptyQuery,
  body: z.strictObject({
    dryRun: z.boolean().optional(),
    confirmationToken: optionalText,
    supplierIds: z.array(looseNumber).optional(),
    forceSupplierIds: z.array(looseNumber).optional(),
    includeCompletedBatches: z.boolean().optional(),
    includeFinalizedBales: z.boolean().optional(),
    applyAuthorizationToken: z.string().optional(),
    productionReleaseId: z.string().optional(),
    algorithmVersion: z.unknown().optional(), // sent by client/src/lib/historicalReplayPreparedRequest.ts; not used (the signed token carries it)
    fingerprint: z.unknown().optional(), // sent by the same client helper; not used
    clientRequestId,
  }),
} satisfies RequestSchemas;
