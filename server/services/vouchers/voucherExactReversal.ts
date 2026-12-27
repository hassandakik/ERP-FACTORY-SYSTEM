import { z } from "zod";
import { emptyQuery, stringParam, type RequestSchemas } from "../../lib/validateRequest";
import { PostingValidationError } from "../accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../accounting/database-posting-dependencies/databasePostingDependencies";
import { createDatabaseVoucherReversalLoader } from "../accounting/databaseVoucherReversalLoader";

export const postingDependencies = createDatabasePostingDependencies();
export const reversalLoader = createDatabaseVoucherReversalLoader();

export function postingStatus(error: PostingValidationError): number {
  // A corrupt idempotency record is a conflict to resolve, not a bad request.
  return error.code === "POSTING_IDEMPOTENCY_CORRUPT" ? 409 : 400;
}

/**
 * Exact reversal of a posted voucher.
 *
 * The reversal is derived entirely from the immutable original, which is locked
 * inside this transaction before anything is read from it: accounting targets,
 * both currency sides, location and source module are inherited, and only the
 * debit and credit sides are swapped. The caller may supply the reversal's
 * identity and date and nothing else — it cannot restate an amount, retarget an
 * account, or reverse a voucher belonging to another company.
 *
 * The reversal is append-only. The original is never edited or deleted, so the
 * history shows both the posting and its reversal.
 *
 * Retries are safe: the engine keys on `voucher-reversal:<company>:<original>`,
 * so a double submission returns the first reversal rather than posting a
 * second one. Reversal-of-reversal chains fail closed.
 */
// The handler answers its own VOUCHER_ID_INVALID for the id, read with Number().
export const exactReversalInput = {
  params: z.strictObject({ voucherId: stringParam }),
  query: emptyQuery,
  body: z
    .strictObject({
      reversalDate: z.string().nullable().optional(),
      reversalVoucherNumber: z.string().nullable().optional(),
      description: z.string().nullable().optional(),
    })
    .optional(),
} satisfies RequestSchemas;
