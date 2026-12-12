import type { Express, Request, Response } from "express";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { bankAccounts, ledgerAccounts } from "@shared/schema";
import { requireAuth, requireNonPOS } from "../../../auth";
import { db } from "../../../db";
import { releaseDebtEnglish } from "../../../i18n/finalCloseoutEnglish";
import { closedPeriodErrorResponse } from "../../../lib/closedPeriodError";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import {
  privilegedMutationRateLimit,
  privilegedReadRateLimit,
  privilegedRequestBudget,
} from "../../../middleware/privilegedEndpointSecurity";
import {
  PostingValidationError,
  postBalancedVoucherTx,
  type PostingActor,
} from "../../../services/accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../../../services/accounting/database-posting-dependencies/databasePostingDependencies";
import {
  GOLDEN_COAST_PHASE9_SOURCE_TYPE,
  GoldenCoastPhase9WithdrawalError,
  buildGoldenCoastPhase9WithdrawalPosting,
  goldenCoastPhase9WithdrawalDigest,
  parseGoldenCoastPhase9WithdrawalInput,
  planGoldenCoastPhase9Withdrawal,
} from "../../../services/accounting/golden-coast/goldenCoastHassanSavingsWithdrawal";
import { isGoldenCoastCompany, type DbLike } from "../golden-coast-cutover-fifo/spGoldenCoastCutoverFifoRoutes";
import { requireSpCompany } from "../spHelpers";
import {
  GoldenCoastPhase9RouteError,
  resolveHassanSavingsAccount,
  validatePaymentAccount,
  hassanSavingsCreditBalance,
  findReplayedWithdrawal,
} from "./spGoldenCoastHassanSavingsWithdrawalRoutesHelpers";
import { validatePhase9Withdrawal } from "./spGoldenCoastSavingsWithdrawalRequestSchemas";

const postingDependencies = createDatabasePostingDependencies();
const phase9RequestBudget = privilegedRequestBudget({ maxBodyBytes: 16 * 1024, maxCollectionItems: 10 });

function actorFromRequest(req: Request): PostingActor {
  return {
    userId: req.user?.id ?? req.session.userId ?? null,
    username: req.session.username ?? null,
    reason: typeof req.body?.reason === "string" ? req.body.reason.trim() : "Golden Coast Phase 9 withdrawal",
  };
}

async function listPaymentAccounts(conn: DbLike, companyId: number) {
  const [ledgerRows, bankRows] = await Promise.all([
    conn
      .select({ id: ledgerAccounts.id, name: ledgerAccounts.name, accountType: ledgerAccounts.accountType })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.companyId, companyId),
          eq(ledgerAccounts.active, true),
          isNull(ledgerAccounts.deletedAt),
          inArray(ledgerAccounts.accountType, ["Cash", "Bank"])
        )
      )
      .orderBy(asc(ledgerAccounts.name)),
    conn
      .select({ id: bankAccounts.id, name: bankAccounts.name })
      .from(bankAccounts)
      .where(and(eq(bankAccounts.companyId, companyId), eq(bankAccounts.active, true), isNull(bankAccounts.deletedAt)))
      .orderBy(asc(bankAccounts.name)),
  ]);
  return [
    ...ledgerRows.map((row) => ({
      kind: "ledger" as const,
      id: Number(row.id),
      name: row.name,
      type: row.accountType,
    })),
    ...bankRows.map((row) => ({ kind: "bank" as const, id: Number(row.id), name: row.name, type: "Bank Account" })),
  ];
}

function respondKnownError(res: Response, error: unknown): boolean {
  if (error instanceof GoldenCoastPhase9RouteError) {
    res.status(error.status).json({ code: error.code, message: error.message });
    return true;
  }
  if (error instanceof GoldenCoastPhase9WithdrawalError) {
    const status =
      error.code === "GC_PHASE9_WITHDRAWAL_EXCEEDS_SAVINGS" || error.code === "GC_PHASE9_BALANCE_INVALID" ? 409 : 400;
    res.status(status).json({ code: error.code, message: error.message });
    return true;
  }
  if (error instanceof PostingValidationError) {
    res.status(400).json({ code: error.code, message: releaseDebtEnglish(error.message) });
    return true;
  }
  const closed = closedPeriodErrorResponse(error);
  if (closed) {
    res.status(closed.status).json(closed.body);
    return true;
  }
  return false;
}

async function handleReadiness(req: Request, res: Response): Promise<void> {
  try {
    const companyId = await requireSpCompany(req, res);
    if (!companyId) return;
    if (!(await isGoldenCoastCompany(db, companyId))) {
      res.status(409).json({
        code: "GC_PHASE9_NOT_CONFIGURED",
        message: releaseDebtEnglish("Golden Coast account setup is not configured."),
      });
      return;
    }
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
    res.status(500).json({ message: getErrorMessage(error) });
  }
}

async function handleWithdrawal(req: Request, res: Response): Promise<void> {
  try {
    const companyId = await requireSpCompany(req, res);
    if (!companyId) return;
    if (!(await isGoldenCoastCompany(db, companyId))) {
      res.status(409).json({
        code: "GC_PHASE9_NOT_CONFIGURED",
        message: releaseDebtEnglish("Golden Coast account setup is not configured."),
      });
      return;
    }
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
    res.status(500).json({ message: getErrorMessage(error) });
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
