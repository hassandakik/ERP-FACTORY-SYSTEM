import type { Express, Request, Response } from "express";

import Decimal from "decimal.js";
import { requireAuth, requireNonPOS } from "../../../auth";
import { db } from "../../../db";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { privilegedMutationRateLimit, privilegedReadRateLimit } from "../../../middleware/privilegedEndpointSecurity";
import { type PostingActor } from "../../../services/accounting/centralPostingEngine";
import {
  GOLDEN_COAST_PHASE9_SOURCE_TYPE,
  parseGoldenCoastPhase9WithdrawalInput,
} from "../../../services/accounting/golden-coast/goldenCoastHassanSavingsWithdrawal";

import { requireGoldenCoastCompany } from "../requireGoldenCoastCompany";
import {
  resolveHassanSavingsAccount,
  hassanSavingsCreditBalance,
} from "../../../services/sp/golden-coast-hassan-savings-withdrawal/spGoldenCoastHassanSavingsWithdrawalHelpers";
import { validatePhase9Withdrawal } from "./spGoldenCoastSavingsWithdrawalRequestSchemas";
import {
  listPaymentAccounts,
  respondKnownError,
  phase9RequestBudget,
} from "../../../services/sp/golden-coast-hassan-savings-withdrawal/savingsWithdrawalAccounts";
import { withdrawHassanSavings } from "../../../services/sp/golden-coast-hassan-savings-withdrawal/withdrawHassanSavings";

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

    const outcome = await withdrawHassanSavings({ companyId, withdrawal, actor });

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
