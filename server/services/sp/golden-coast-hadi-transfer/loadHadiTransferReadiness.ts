import { db } from "../../../db";
import {
  type GoldenCoastPhase7CompanyPair,
  type ResolvedPhase7Accounts,
  resolveCompanyPair,
  assertHadiCompanyAuthorized,
  resolvePhase7Accounts,
} from "./spGoldenCoastHadiTransferResolveCompanyPair";
import {
  listCashAccounts,
  gcSalesCashSignedBalance,
  outstandingPhase7HadiCollections,
} from "../../../routes/sp/golden-coast-hadi-transfer/findReplayedTransfer";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { gcSalesCashPayableBalance } from "../../accounting/golden-coast/goldenCoastSalesCashPayable";

export function loadHadiTransferReadiness(companyId: number) {
  return db.transaction(async (tx) => {
    const blockers: string[] = [];
    let pair: GoldenCoastPhase7CompanyPair | null = null;
    let accounts: ResolvedPhase7Accounts | null = null;
    let balances: { gcSalesCashPayableBalanceUsd: string; outstandingHadiCollectionsUsd: string } | null = null;
    let hadiCashAccounts: Awaited<ReturnType<typeof listCashAccounts>> = [];
    let goldenCoastCashAccounts: Awaited<ReturnType<typeof listCashAccounts>> = [];

    try {
      pair = await resolveCompanyPair(tx, companyId);
      assertHadiCompanyAuthorized(pair);
      accounts = await resolvePhase7Accounts(tx, pair);

      await assertTransactionCompanyScope(tx, pair.goldenCoastCompanyId);
      balances = {
        gcSalesCashPayableBalanceUsd: gcSalesCashPayableBalance(
          await gcSalesCashSignedBalance(tx, companyId, accounts.gcSalesCashAccountId)
        ),
        outstandingHadiCollectionsUsd: await outstandingPhase7HadiCollections(tx, companyId),
      };
      goldenCoastCashAccounts = await listCashAccounts(tx, pair.goldenCoastCompanyId);

      await assertTransactionCompanyScope(tx, pair.hadiCompanyId);
      hadiCashAccounts = await listCashAccounts(tx, pair.hadiCompanyId);
      await assertTransactionCompanyScope(tx, pair.goldenCoastCompanyId);
      if (hadiCashAccounts.length === 0)
        blockers.push("HADI has no active cash or bank account available for Phase 7.");
      if (goldenCoastCashAccounts.length === 0) {
        blockers.push("Golden Coast has no active cash or bank account available for HADI remittance.");
      }
    } catch (error) {
      blockers.push(error instanceof Error ? error.message : String(error));
    }

    return {
      pair,
      accounts,
      balances,
      hadiCashAccounts,
      goldenCoastCashAccounts,
      blockers,
      canTransfer: blockers.length === 0,
    };
  });
}
