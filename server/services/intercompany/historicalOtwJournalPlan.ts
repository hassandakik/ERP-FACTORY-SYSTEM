import { exactAmount } from "./cutoverAuditCore";
import type { ErpVoucherLine } from "../accounting/erpVoucherPosting";

/** Net deltas only: reclassify an already-capitalized purchase, never add GIT
 * or external supplier liability a second time. Phase 3 clearing already holds
 * the transferred external supplier balance (which may be less than gross cost).
 */
export function historicalOtwJournalPlan(input: {
  cost: string; erpClearingId: number; propertiesClearingId: number; gitId: number; propertiesSupplierId: number;
  purchaseId: number; receivableId: number; salesId: number; cogsId: number;
}) {
  const amount = exactAmount(input.cost);
  if (!amount.gt(0) || !amount.eq(amount.toDecimalPlaces(2))) throw new Error("Landed cost must be positive and cent-exact");
  const value = amount.toFixed(2);
  const ids = [input.erpClearingId,input.propertiesClearingId,input.gitId,input.propertiesSupplierId,input.purchaseId,input.receivableId,input.salesId,input.cogsId];
  if (ids.some((id)=>!Number.isSafeInteger(id)||id<=0)) throw new Error("Verified posting targets required");
  // Supplier IDs and ledger IDs occupy different namespaces.
  const ledgerIds = ids.filter((_,index)=>index!==3);
  if(new Set(ledgerIds).size!==ledgerIds.length) throw new Error("Migration ledger accounts must be distinct");
  const pair=(debit: number,credit: number,narration: string): ErpVoucherLine[] => [
    {ledgerAccountId:debit,debit:value,narration},{ledgerAccountId:credit,credit:value,narration},
  ];
  return {
    // Keep the old purchase and its old GIT capitalization intact as evidence.
    // A separate journal releases the old GIT once; the linked destination PO re-establishes it once.
    erpRelease: pair(input.erpClearingId,input.gitId,"Reclassify original OTW capitalization; no stock receipt"),
    destinationPurchase: [
      {ledgerAccountId:input.gitId,debit:value,narration:"Same goods in transit at original landed cost"},
      {supplierId:input.propertiesSupplierId,credit:value,narration:"Properties at-cost resale payable"},
    ] as ErpVoucherLine[],
    // The external liability already moved in Phase 3. Use clearing, NOT supplier.
    sourcePurchase: pair(input.purchaseId,input.propertiesClearingId,"Historical external PO: liability already centralized"),
    sourceSale: pair(input.receivableId,input.salesId,"At-cost resale; no markup"),
    sourceCost: [
      ...pair(input.cogsId,input.purchaseId,"Release historical purchase cost"),
      ...pair(input.salesId,input.cogsId,"Eliminate internal revenue and COGS"),
    ],
  };
}

export function historicalOtwClearingRemainder(transferredSignedBalance:string, grossResale:string) {
  const transferred=exactAmount(transferredSignedBalance),gross=exactAmount(grossResale);
  if(gross.lt(0))throw new Error("Gross resale cannot be negative");
  const erp=transferred.plus(gross);
  return {erp:erp.toFixed(2),properties:erp.negated().toFixed(2)};
}
