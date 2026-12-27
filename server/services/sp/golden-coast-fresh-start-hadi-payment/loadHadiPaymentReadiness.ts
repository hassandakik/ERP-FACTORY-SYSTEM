import { db } from "../../../db";
import {
  resolvePair,
  assertHadiAuthorized,
  resolveAccounts,
  listHadiCashAccounts,
} from "./spGoldenCoastFreshStartHadiPaymentResolvePair";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { balancesForPayment } from "./hadiPaymentBalances";

export function loadHadiPaymentReadiness(companyId: number) {
  return db.transaction(async (tx) => {
    const pair = await resolvePair(tx, companyId);
    assertHadiAuthorized(pair);
    const accounts = await resolveAccounts(tx, pair);
    await assertTransactionCompanyScope(tx, pair.goldenCoastCompanyId);
    const balances = await balancesForPayment(tx, companyId, accounts.ids);
    await assertTransactionCompanyScope(tx, pair.hadiCompanyId);
    const hadiCashAccounts = await listHadiCashAccounts(tx, pair.hadiCompanyId);
    await assertTransactionCompanyScope(tx, pair.goldenCoastCompanyId);
    const maximum = Math.min(
      Number(balances.gcSalesCashPayableUsd),
      Number(balances.outstandingHadiSalesCashUsd),
      Number(balances.hadiIntercompanyAssetUsd)
    );
    return {
      pair,
      accounts: { ...accounts.ids, ...accounts.names },
      ...balances,
      maximumPaymentUsd: Math.max(0, maximum).toFixed(2),
      hadiCashAccounts,
      ready: maximum > 0 && hadiCashAccounts.length > 0,
    };
  });
}
