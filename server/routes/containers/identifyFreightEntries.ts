import type { voucherEntries } from "@shared/schema";
import { isCreditOnlyEntry, isDebitOnlyEntry } from "../../services/containers/containerHelpers";
export function identifyFreightEntries(
  existingEntries: (typeof voucherEntries.$inferSelect)[],
  poFreightParentAcctId: number | null
) {
  let purchasesEntryId: number | null = null;
  let mainCrEntryId: number | null = null;
  const toDeleteIds: number[] = [];
  const freightCrCandidates: number[] = [];
  for (const entry of existingEntries) {
    const acctId = entry.ledgerAccountId;
    const isDebit = isDebitOnlyEntry(entry);
    const isCredit = isCreditOnlyEntry(entry);
    if (isCredit && acctId === poFreightParentAcctId) {
      freightCrCandidates.push(entry.id);
    } else if (isDebit && purchasesEntryId === null) {
      purchasesEntryId = entry.id;
    } else if (isCredit && mainCrEntryId === null) {
      mainCrEntryId = entry.id;
    } else {
      toDeleteIds.push(entry.id);
    }
  }
  const freightCrEntryId = freightCrCandidates[0] ?? null;
  toDeleteIds.push(...freightCrCandidates.slice(1));

  return { purchasesEntryId, freightCrEntryId, mainCrEntryId, toDeleteIds };
}

export function classifyParentEntries(
  existingEntries: (typeof voucherEntries.$inferSelect)[],
  parentCreditAcctId: number | null,
  newFreightParentAccountId: number | null
) {
  let parentCreditEntryId: number | null = null;
  let purchasesAcctId: number | null = null;
  const toDeleteIds: number[] = [];

  for (const entry of existingEntries) {
    const acctId = entry.ledgerAccountId;
    const isDebit = isDebitOnlyEntry(entry);
    const isCredit = isCreditOnlyEntry(entry);

    if (isCredit && acctId === parentCreditAcctId && parentCreditEntryId === null) {
      parentCreditEntryId = entry.id;
    } else {
      toDeleteIds.push(entry.id);
      if (isDebit && acctId !== newFreightParentAccountId && !purchasesAcctId) {
        purchasesAcctId = acctId;
      }
    }
  }

  return { parentCreditEntryId, purchasesAcctId, toDeleteIds };
}
