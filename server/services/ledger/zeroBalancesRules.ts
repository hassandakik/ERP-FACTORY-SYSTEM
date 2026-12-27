import { z } from "zod";
import { emptyQuery, type RequestSchemas } from "../../lib/validateRequest";

export const ZERO_BALANCES_AFTER_CLOSE_MESSAGE =
  "Opening balances cannot be zeroed after a fiscal period has been closed. Post an adjusting journal dated after the closed period instead.";

export class ZeroBalancesRefusal extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

// The handler keeps its "No accounts selected" / "No valid accounts found" checks.
export const zeroBalancesInput = {
  query: emptyQuery,
  body: z.strictObject({ accountIds: z.array(z.union([z.number(), z.string()])).optional() }),
} satisfies RequestSchemas;
