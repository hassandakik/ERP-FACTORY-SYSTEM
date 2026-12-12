/**
 * Request schema for POST /api/sp/golden-coast/phase9/hassan-savings-withdrawal
 * (spGoldenCoastHassanSavingsWithdrawalRoutes.ts). Kept beside the route
 * because that module is at the source-size cap.
 */
import { z } from "zod";
import { validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { amountish, numberish, spWriteFields } from "../request-schemas/spRequestSchemas";

/** Read by parseGoldenCoastPhase9WithdrawalInput and actorFromRequest. */
export const phase9WithdrawalInput = {
  body: z.strictObject({
    ...spWriteFields,
    withdrawalDate: z.string().optional(),
    amountUsd: amountish.optional(),
    reference: z.string().nullable().optional(),
    paymentAccount: z.strictObject({ kind: z.string(), id: numberish }).nullable().optional(),
  }),
} satisfies RequestSchemas;

/** The mounted validator (one import keeps the route file under the line cap). */
export const validatePhase9Withdrawal = validateRequest(phase9WithdrawalInput);
