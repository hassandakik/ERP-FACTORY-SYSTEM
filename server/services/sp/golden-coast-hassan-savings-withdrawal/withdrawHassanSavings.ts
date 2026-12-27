import type { DbTransaction } from "../../../db";
import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { isGoldenCoastCompany } from "../golden-coast-cutover-fifo/spGoldenCoastCutoverFifoHelpers";
import {
  GoldenCoastPhase9RouteError,
  resolveHassanSavingsAccount,
  validatePaymentAccount,
  findReplayedWithdrawal,
  hassanSavingsCreditBalance,
} from "./spGoldenCoastHassanSavingsWithdrawalHelpers";
import {
  goldenCoastPhase9WithdrawalDigest,
  planGoldenCoastPhase9Withdrawal,
  buildGoldenCoastPhase9WithdrawalPosting,
  type GoldenCoastPhase9WithdrawalInput,
} from "../../accounting/golden-coast/goldenCoastHassanSavingsWithdrawal";
import Decimal from "decimal.js";
import { postBalancedVoucherTx } from "../../accounting/centralPostingEngine";
import { postingDependencies } from "./savingsWithdrawalAccounts";
import type { PostingActor } from "../../accounting/centralPostingEngineHelpers";

interface WithdrawHassanSavingsInput {
  companyId: number;
  withdrawal: GoldenCoastPhase9WithdrawalInput;
  actor: PostingActor;
}

async function lockSavingsWithdrawal(
  tx: DbTransaction,
  { companyId, withdrawal }: { companyId: number; withdrawal: GoldenCoastPhase9WithdrawalInput }
) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-phase9:${companyId}`}))`);
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-phase9:${companyId}:${withdrawal.clientRequestId}`}))`
  );
  if (!(await isGoldenCoastCompany(tx, companyId))) {
    throw new GoldenCoastPhase9RouteError(
      "Golden Coast account setup is not configured",
      "GC_PHASE9_NOT_CONFIGURED",
      409
    );
  }
}

export function withdrawHassanSavings({ companyId, withdrawal, actor }: WithdrawHassanSavingsInput) {
  return db.transaction(async (tx) => {
    await lockSavingsWithdrawal(tx, { companyId, withdrawal });

    const savingsAccount = await resolveHassanSavingsAccount(tx, companyId);
    await validatePaymentAccount(tx, companyId, withdrawal.paymentAccount);
    if (withdrawal.paymentAccount.kind === "ledger" && withdrawal.paymentAccount.id === savingsAccount.id) {
      throw new GoldenCoastPhase9RouteError(
        "paymentAccount cannot be the Hassan Savings account itself",
        "GC_PHASE9_PAYMENT_ACCOUNT_INVALID",
        400
      );
    }

    const withdrawalDigest = goldenCoastPhase9WithdrawalDigest({
      withdrawal,
      hassanSavingsAccountId: savingsAccount.id,
    });
    const replayed = await findReplayedWithdrawal(tx, companyId, withdrawal, savingsAccount.id, withdrawalDigest);
    if (replayed) {
      const currentBalance = await hassanSavingsCreditBalance(
        tx,
        companyId,
        savingsAccount.id,
        withdrawal.withdrawalDate
      );
      return {
        replayed: true as const,
        withdrawal,
        savingsAccount,
        savingsBalanceAfterUsd: new Decimal(currentBalance).toDecimalPlaces(2).toFixed(2),
        voucher: replayed.voucher,
        entries: replayed.entries,
      };
    }

    // Serialize the balance cap against every voucher-entry writer. This database table lock
    // conflicts with the ROW EXCLUSIVE lock taken by all voucher entry inserts, including
    // manual journals and non-Phase-9 accounting routes, so the balance cannot change between
    // this cap check and the Phase 9 posting commit.
    await tx.execute(sql`LOCK TABLE voucher_entries IN SHARE ROW EXCLUSIVE MODE`);

    const savingsBalanceUsd = await hassanSavingsCreditBalance(
      tx,
      companyId,
      savingsAccount.id,
      withdrawal.withdrawalDate
    );
    const plan = planGoldenCoastPhase9Withdrawal({ withdrawal, savingsBalanceUsd });
    const request = buildGoldenCoastPhase9WithdrawalPosting({
      plan,
      hassanSavingsAccountId: savingsAccount.id,
      withdrawalDigest,
      actor,
    });
    const posted = await postBalancedVoucherTx(tx, request, postingDependencies);
    return {
      replayed: posted.replayed,
      withdrawal,
      plan,
      savingsAccount,
      savingsBalanceAfterUsd: plan.savingsBalanceAfterUsd,
      voucher: posted.voucher,
      entries: posted.entries,
    };
  });
}
