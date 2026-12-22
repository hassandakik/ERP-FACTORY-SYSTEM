import { updateLedgerAccountSchema } from "@shared/schema";

import {
  LEDGER_ACCOUNT_DELETE_VIA_EDIT_CODE,
  LEDGER_ACCOUNT_DELETE_VIA_EDIT_MESSAGE,
} from "./ledgerParentErrorResponse";

export class LedgerAccountUpdateRefusal extends Error {
  constructor(
    readonly status: number,
    readonly body: { message: string; code?: string }
  ) {
    super(body.message);
    this.name = "LedgerAccountUpdateRefusal";
  }
}

export function parseLedgerInput(input: Record<string, unknown> | null | undefined, accountId: number) {
  if (input && typeof input === "object" && "deletedAt" in input) {
    throw new LedgerAccountUpdateRefusal(400, {
      message: LEDGER_ACCOUNT_DELETE_VIA_EDIT_MESSAGE,
      code: LEDGER_ACCOUNT_DELETE_VIA_EDIT_CODE,
    });
  }

  const parsed = updateLedgerAccountSchema.parse({
    ...input,
    id: accountId,
  });

  // A partial edit must only write fields explicitly supplied by the caller.
  // Defaults from the insert-derived schema are not changes (especially for
  // account class, group membership, active state, and opening balances).
  for (const key of Object.keys(parsed) as Array<keyof typeof parsed>) {
    if (key !== "id" && !Object.prototype.hasOwnProperty.call(input ?? {}, key)) delete parsed[key];
  }
  return parsed;
}
