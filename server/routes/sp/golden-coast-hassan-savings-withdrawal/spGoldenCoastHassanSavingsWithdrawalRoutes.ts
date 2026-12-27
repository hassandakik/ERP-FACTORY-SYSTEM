import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { requireAuth, requireNonPOS } from "../../../auth";
import { db } from "../../../db";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { privilegedMutationRateLimit, privilegedReadRateLimit } from "../../../middleware/privilegedEndpointSecurity";
import { postBalancedVoucherTx, type PostingActor } from "../../../services/accounting/centralPostingEngine";
import {
  GOLDEN_COAST_PHASE9_SOURCE_TYPE,
  buildGoldenCoastPhase9WithdrawalPosting,
  goldenCoastPhase9WithdrawalDigest,
  parseGoldenCoastPhase9WithdrawalInput,
  planGoldenCoastPhase9Withdrawal,
} from "../../../services/accounting/golden-coast/goldenCoastHassanSavingsWithdrawal";
import { isGoldenCoastCompany } from "../../../services/sp/golden-coast-cutover-fifo/spGoldenCoastCutoverFifoHelpers";
import { requireGoldenCoastCompany } from "../requireGoldenCoastCompany";
import {
  GoldenCoastPhase9RouteError,
  resolveHassanSavingsAccount,
  validatePaymentAccount,
  hassanSavingsCreditBalance,
  findReplayedWithdrawal,
} from "../../../services/sp/golden-coast-hassan-savings-withdrawal/spGoldenCoastHassanSavingsWithdrawalHelpers";
import { validatePhase9Withdrawal } from "./spGoldenCoastSavingsWithdrawalRequestSchemas";
import {
  listPaymentAccounts,
  respondKnownError,
  postingDependencies,
  phase9RequestBudget,
} from "../../../services/sp/golden-coast-hassan-savings-withdrawal/savingsWithdrawalAccounts";

function actorFromRequest(req: Request): PostingActor {
  return {
    userId: req.user?.id ?? req.session.userId ?? null,
    username: req.session.username ?? null,
    reason: typeof req.body?.reason === "string" ? req.body.reason.trim() : "Golden Coast Phase 9 withdrawal",
  };
}

async function handleReadiness(req: Request, res: Response): Promise<void> {
  try {
    const companyId = await requireGoldenCoastCompany(db, req, res, "GC_PHASE9_NOT_CONFIGURED");
    if (!companyId) return;
    const savingsAccount = await resolveHassanSavingsAccount(db, companyId);
    const [savingsBalanceUsd, paymentAccounts] = await Promise.all([
      hassanSavingsCreditBalance(db, companyId, savingsAccount.id),
      listPaymentAccounts(db, companyId),
    ]);
    const normalizedBalance = new Decimal(savingsBalanceUsd).toDecimalPlaces(2).toFixed(2);
    res.json({
      ready: paymentAccounts.length > 0 && new Decimal(normalizedBalance).gte(0),
      companyId,
      hassanSavingsAccount: savingsAccount,
      availableSavingsUsd: normalizedBalance,
      paymentAccounts,
      sourceType: GOLDEN_COAST_PHASE9_SOURCE_TYPE,
    });
  } catch (error: unknown) {
    logger.error("Golden Coast Phase 9 readiness failed", { error });
    if (respondKnownError(res, error)) return;
    sendHttpError(res, error);
  }
}

async function handleWithdrawal(req: Request, res: Response): Promise<void> {
  try {
    const companyId = await requireGoldenCoastCompany(db, req, res, "GC_PHASE9_NOT_CONFIGURED");
    if (!companyId) return;
    const withdrawal = parseGoldenCoastPhase9WithdrawalInput({ companyId, body: req.body });
    const actor = actorFromRequest(req);

    const outcome = await db.transaction(async (tx) => {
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

    res.status(outcome.replayed ? 200 : 201).json({
      ok: true,
      replayed: outcome.replayed,
      companyId,
      clientRequestId: outcome.withdrawal.clientRequestId,
      amountUsd: outcome.withdrawal.amountUsd,
      availableSavingsAfterUsd: outcome.savingsBalanceAfterUsd,
      hassanSavingsAccountId: outcome.savingsAccount.id,
      voucher: outcome.voucher,
      entries: outcome.entries,
    });
  } catch (error: unknown) {
    logger.error("Golden Coast Phase 9 Hassan Savings withdrawal failed", { error });
    if (respondKnownError(res, error)) return;
    sendHttpError(res, error);
  }
}

export function registerSpGoldenCoastPhase9HassanSavingsWithdrawalRoutes(app: Express): void {
  app.get(
    "/api/sp/golden-coast/phase9/hassan-savings-withdrawal/readiness",
    privilegedReadRateLimit,
    requireAuth,
    requireNonPOS,
    (req, res) => void handleReadiness(req, res)
  );

  app.post(
    "/api/sp/golden-coast/phase9/hassan-savings-withdrawal",
    privilegedMutationRateLimit,
    phase9RequestBudget,
    requireAuth,
    requireNonPOS,
    validatePhase9Withdrawal,
    (req, res) => void handleWithdrawal(req, res)
  );
}
