// Extracted from ./rebuildPosSaleUpdate.ts
import type { preparePosSaleUpdate } from "./preparePosSaleUpdate";
type RebuildPosSaleUpdateInput = Extract<Awaited<ReturnType<typeof preparePosSaleUpdate>>, { done: false }>;
export function resolveGoldenCoastPayment(
  rawPaymentAccountType: RebuildPosSaleUpdateInput["rawPaymentAccountType"],
  rawPaymentAccountId: RebuildPosSaleUpdateInput["rawPaymentAccountId"],
  oldPaymentEntry: { bankAccountId: number | null; ledgerAccountId: number | null } | undefined
) {
  const resolvePaymentType = (): "bank" | "cash" =>
    rawPaymentAccountType === "bank" || rawPaymentAccountType === "cash"
      ? rawPaymentAccountType
      : oldPaymentEntry?.bankAccountId
        ? "bank"
        : "cash";
  const normalizedPaymentType = resolvePaymentType();
  const resolvePaymentAccount = () =>
    Number(rawPaymentAccountId || oldPaymentEntry?.bankAccountId || oldPaymentEntry?.ledgerAccountId || 0);
  const normalizedPaymentId = resolvePaymentAccount();
  if (!Number.isInteger(normalizedPaymentId) || normalizedPaymentId <= 0) {
    throw new Error("Golden Coast POS edit requires a valid cash or bank payment account");
  }

  return { normalizedPaymentId, normalizedPaymentType };
}
