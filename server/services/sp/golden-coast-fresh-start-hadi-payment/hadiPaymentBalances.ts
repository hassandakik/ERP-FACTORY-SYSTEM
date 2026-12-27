import type { GoldenCoastFreshStartHadiPaymentAccounts } from "../../accounting/golden-coast/goldenCoastFreshStartHadiPayment";
import {
  debitBalance,
  outstandingHadiSalesCash,
  type DatabaseTransaction,
} from "./spGoldenCoastFreshStartHadiPaymentResolvePair";

export async function balancesForPayment(
  tx: DatabaseTransaction,
  companyId: number,
  accounts: GoldenCoastFreshStartHadiPaymentAccounts
) {
  const [gcSalesCashRaw, outstandingHadiSalesCashUsd, hadiIntercompanyAssetRaw] = await Promise.all([
    debitBalance(tx, companyId, accounts.gcSalesCashAccountId),
    outstandingHadiSalesCash(tx, companyId),
    debitBalance(tx, companyId, accounts.goldenCoastHadiIntercompanyAccountId),
  ]);
  return {
    gcSalesCashPayableUsd: Math.max(0, -Number(gcSalesCashRaw)).toFixed(2),
    outstandingHadiSalesCashUsd: Math.max(0, Number(outstandingHadiSalesCashUsd)).toFixed(2),
    hadiIntercompanyAssetUsd: Math.max(0, Number(hadiIntercompanyAssetRaw)).toFixed(2),
  };
}
