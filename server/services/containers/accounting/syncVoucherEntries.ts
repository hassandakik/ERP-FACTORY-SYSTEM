import { planVoucherFreight } from "../../../routes/containers/accounting/syncVoucherPlan";
/**
 * containerAccountingRoutes: ContainerSyncVoucher endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { db } from "../../../db";
import { voucherEntries } from "@shared/schema";
import { eq } from "drizzle-orm";
import { toMoney } from "../../../lib/money";
import { usdLineAmounts } from "../../factory/factory-voucher-posting/factoryVoucherPosting";

type Entry = typeof voucherEntries.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
function debitOnly(entry: Entry) {
  return toMoney(entry.debitAmount).gt(0) && toMoney(entry.creditAmount).isZero();
}
function creditOnly(entry: Entry) {
  return toMoney(entry.creditAmount).gt(0) && toMoney(entry.debitAmount).isZero();
}
export function standardDebit(entry: Entry) {
  if (debitOnly(entry)) return true;
  if (creditOnly(entry)) return false;
  const nar = (entry.narration || "").toLowerCase();
  return !entry.supplierId && (nar.includes("purchases") || nar.includes("owes us"));
}
export async function updateOwnFreightEntries(
  tx: Tx,
  entries: Entry[],
  { poIntercoTotal, poFreight, freightAccountId }: ReturnType<typeof planVoucherFreight>
) {
  let purchasesAcctId: number | null = null;
  let freightCrFound = false;
  for (const entry of entries) {
    if (debitOnly(entry)) {
      if (!purchasesAcctId) purchasesAcctId = entry.ledgerAccountId ?? null;
      // Goods DR entry — update to intercoTotal; freight DR will be added/kept separately
      if (entry.ledgerAccountId !== freightAccountId) {
        await tx
          .update(voucherEntries)
          .set(usdLineAmounts(poIntercoTotal.toFixed(2), 0))
          .where(eq(voucherEntries.id, entry.id));
      }
    } else if (creditOnly(entry)) {
      const freightCredit = await updateCredit(tx, entry, { poIntercoTotal, poFreight, freightAccountId });
      freightCrFound = freightCredit || freightCrFound;
    }
  }

  return { purchasesAcctId, freightCrFound };
}
async function updateCredit(
  tx: Tx,
  entry: Entry,
  {
    poIntercoTotal,
    poFreight,
    freightAccountId,
  }: Pick<ReturnType<typeof planVoucherFreight>, "poIntercoTotal" | "poFreight" | "freightAccountId">
) {
  if (entry.ledgerAccountId === freightAccountId) {
    // Freight CR entry — update to current freight amount

    await tx
      .update(voucherEntries)
      .set(usdLineAmounts(0, poFreight.toFixed(2)))
      .where(eq(voucherEntries.id, entry.id));
  } else {
    // Goods CR entry (supplier account) — update to intercoTotal
    await tx
      .update(voucherEntries)
      .set(usdLineAmounts(0, poIntercoTotal.toFixed(2)))
      .where(eq(voucherEntries.id, entry.id));
  }
  return entry.ledgerAccountId === freightAccountId;
}
