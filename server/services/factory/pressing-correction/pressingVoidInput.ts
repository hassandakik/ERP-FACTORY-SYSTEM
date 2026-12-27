import { z } from "zod";
import { emptyQuery, stringIdParams, type RequestSchemas } from "../../../lib/validateRequest";

export const SUPERVISORS = new Set(["Admin", "Owner"]);

export const correctionRequest = z
  .object({
    // Legacy clients may still send a reason, but none is required.
    reason: z.string().trim().max(1000).optional(),
  })
  .strict();

// client/src/pages/factory/bale-stock-entry/PressingCorrectionReview.tsx posts {} to both routes.
export const voidInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.union([z.undefined(), correctionRequest]),
} satisfies RequestSchemas;

export class CorrectionError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export function validId(raw: string): number {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1)
    throw new CorrectionError(400, "INVALID_CONFIRMATION_ID", "Invalid pressing confirmation identifier");
  return id;
}
