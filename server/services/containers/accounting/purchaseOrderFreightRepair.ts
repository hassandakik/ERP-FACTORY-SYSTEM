import { voucherEntries } from "@shared/schema";
import { differsByMoreThanTolerance as differs } from "../updateIntercoParentVoucherAmount";
import { isCreditOnlyEntry as isCreditOnly, isDebitOnlyEntry as isDebitOnly } from "../containerHelpers";
import { moneyString, sumMoney, toMoney } from "../../../lib/money";
import { usdLineAmounts } from "../../factory/factory-voucher-posting/factoryVoucherPosting";
import type { ResyncPoVoucherCostingArgs } from "../../../routes/containers/accounting/costingVoucherResyncTypes";
import { insertVoucherEntriesTx, updateVoucherEntryTx } from "../../accounting/voucher-entry-writes/voucherEntryWrites";

type Entries = (typeof voucherEntries.$inferSelect)[];
export function needsFreightRepair(
  {
    hasParentFreight,
    isSameCompanyPo,
    poFreightParentAccountId,
    poFreight,
    grossTotal,
    hasOwnFreight,
    freightAccountId,
  }: ResyncPoVoucherCostingArgs,
  entries: Entries
) {
  // ── Determine if a repair is needed ──────────────────────────
  let freightEntryMissing = false;
  if (hasParentFreight) {
    if (isSameCompanyPo) {
      // Same-company: freight CR entry must exist at freightParentAccountId
      const freightCrEntry = entries.find(
        (e) => Number(e.ledgerAccountId) === poFreightParentAccountId && isCreditOnly(e)
      );
      freightEntryMissing = !freightCrEntry || differs(toMoney(freightCrEntry.creditAmount), poFreight);
    } else {
      // Interco: detect old single-DR structure or wrong DR sum → needs rebuild
      const drEntries = entries.filter((e) => isDebitOnly(e));
      const drSum = sumMoney(drEntries.map((e) => e.debitAmount));
      const strayFreightCr = poFreightParentAccountId
        ? entries.some((e) => Number(e.ledgerAccountId) === poFreightParentAccountId && toMoney(e.creditAmount).gt(0))
        : false;
      freightEntryMissing = drEntries.length !== 2 || differs(drSum, grossTotal) || strayFreightCr;
    }
  } else if (hasOwnFreight) {
    // Own-freight: freight CR to freightAccountId must exist in child's voucher
    const freightCrEntry = entries.find((e) => e.ledgerAccountId === freightAccountId && toMoney(e.creditAmount).gt(0));
    freightEntryMissing = !freightCrEntry;
  }
  return freightEntryMissing;
}
export async function repairOwnFreight(
  tx: import("../../../db").DbTransaction,
  args: ResyncPoVoucherCostingArgs,
  entries: Entries,
  poVoucherId: number
) {
  const { freightAccountId, intercoTotal, poFreight } = args;
  const narration = freightNarration(args);
  // Own-freight: DR Purchases (goods) + DR FreightOwnAccount (freight)
  //              CR Supplier (goods) + CR FreightOwnAccount (freight)
  let purchasesAcctId: number | null = null;
  let freightCrFound = false;
  for (const entry of entries) {
    const applyDebitEntry = async () => {
      const isDebit = isDebitOnly(entry);
      const isCredit = isCreditOnly(entry);
      if (isDebit) {
        if (!purchasesAcctId) purchasesAcctId = entry.ledgerAccountId ?? null;
        if (entry.ledgerAccountId !== freightAccountId) {
          await updateVoucherEntryTx(tx, entry.id, usdLineAmounts(moneyString(intercoTotal), 0));
        }
      } else if (isCredit) {
        if (entry.ledgerAccountId === freightAccountId) {
          freightCrFound = true;
          await updateVoucherEntryTx(tx, entry.id, usdLineAmounts(0, moneyString(poFreight)));
        } else {
          await updateVoucherEntryTx(tx, entry.id, usdLineAmounts(0, moneyString(intercoTotal)));
        }
      }
    };
    await applyDebitEntry();
  }
  if (!freightCrFound && purchasesAcctId) {
    await insertVoucherEntriesTx(tx, [
      {
        voucherId: poVoucherId,
        ledgerAccountId: purchasesAcctId,
        ...usdLineAmounts(moneyString(poFreight), 0),
        narration: narration,
      },
      {
        voucherId: poVoucherId,
        ledgerAccountId: freightAccountId,
        ...usdLineAmounts(0, moneyString(poFreight)),
        narration: narration,
      },
    ]);
  }
}

export function freightNarration({ po, cNum }: ResyncPoVoucherCostingArgs) {
  return `Freight - ${po.poNumber}${cNum && cNum !== String(po.id) ? ` (${cNum})` : ""}`;
}
