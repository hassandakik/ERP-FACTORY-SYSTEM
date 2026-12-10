/**
 * A linked-receipt local charge is a Payment voucher: Dr inventory (or the
 * import expense) / Cr the account the charge was paid from or is owed to.
 * Only these ledger types may be that paid-from account; expense and
 * purchase accounts such as "Purchases" are refused by the server.
 */
// Existing ERP duties and transporter agents are also maintained as Loans ledgers.
export const LINKED_LOCAL_CHARGE_CREDIT_TYPES: ReadonlySet<string> = new Set([
  "Asset", "Current Asset", "Liability", "Current Liability", "Bank", "Cash", "Loans",
]);

export function isLinkedLocalChargeCreditAccount(
  account: { id: string | number; accountType?: string | null; active?: boolean | null },
  excludedIds: readonly (number | null | undefined)[] = [],
): boolean {
  return !!account.accountType && LINKED_LOCAL_CHARGE_CREDIT_TYPES.has(account.accountType) &&
    account.active !== false && !excludedIds.some((id) => id != null && Number(id) === Number(account.id));
}
