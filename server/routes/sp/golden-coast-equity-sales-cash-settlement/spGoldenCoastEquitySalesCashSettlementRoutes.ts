import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { requireAuth, requireNonPOS } from "../../../auth";
import { db } from "../../../db";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { privilegedMutationRateLimit, privilegedReadRateLimit } from "../../../middleware/privilegedEndpointSecurity";
import { postBalancedVoucherTx } from "../../../services/accounting/centralPostingEngine";
import {
  buildGoldenCoastEquitySalesCashPosting,
  goldenCoastEquitySalesCashDigest,
  parseGoldenCoastEquitySalesCashInput,
  planGoldenCoastEquitySalesCashSettlement,
} from "../../../services/accounting/golden-coast-equity-sales-cash-settlement/goldenCoastEquitySalesCashSettlement";
import { isGoldenCoastCompany } from "../../../services/sp/golden-coast-cutover-fifo/spGoldenCoastCutoverFifoHelpers";
import { requireGoldenCoastCompany } from "../requireGoldenCoastCompany";
import { actorFromRequest } from "./spGoldenCoastEquitySalesCashSettlementRoutesCreditBalance";
import {
  GoldenCoastEquitySalesCashRouteError,
  conservativePayable,
  creditBalance,
  equitySalesCashRequestBudget,
  postingAccounts,
  postingDependencies,
  resolveAccounts,
} from "../../../services/sp/golden-coast-equity-sales-cash-settlement/spGoldenCoastEquitySalesCashSettlementCreditBalance";
import { respondKnownError, handleReadiness } from "./spGoldenCoastEquitySalesCashSettlementRoutesHelpers";
import { validateRequest } from "../../../lib/validateRequest";
import {
  findReplayedSettlement,
  conservativeCreditBalance,
  equitySalesCashSettlementInput,
} from "../../../services/sp/golden-coast-equity-sales-cash-settlement/equitySalesSettlementReplay";

async function handleSettlement(req: Request, res: Response): Promise<void> {
  try {
    const companyId = await requireGoldenCoastCompany(db, req, res, "GC_EQUITY_SALES_CASH_NOT_CONFIGURED");
    if (!companyId) return;
    const settlement = parseGoldenCoastEquitySalesCashInput({ companyId, body: req.body });
    const actor = actorFromRequest(req);

    const outcome = await db.transaction(async (tx) => {
      // Phase 7, Phase 10 and this route all reduce the same GC Sales Cash
      // tracker, so they serialize against the same company locks.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-phase7:${companyId}`}))`);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-phase10:${companyId}`}))`);
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-equity-sales-cash:${companyId}:${settlement.clientRequestId}`}))`
      );
      if (!(await isGoldenCoastCompany(tx, companyId))) {
        throw new GoldenCoastEquitySalesCashRouteError(
          "Golden Coast account setup is not configured",
          "GC_EQUITY_SALES_CASH_NOT_CONFIGURED",
          409
        );
      }

      const accounts = await resolveAccounts(tx, companyId);
      const posting = postingAccounts(accounts);
      const settlementDigest = goldenCoastEquitySalesCashDigest({ settlement, accounts: posting });
      const replayed = await findReplayedSettlement(tx, companyId, settlement, posting, settlementDigest);
      if (replayed) {
        const [payableUsd, hassanEquityUsd] = await Promise.all([
          conservativePayable(tx, companyId, accounts.gcSalesCash.id),
          creditBalance(tx, companyId, accounts.hassanEquity.id, accounts.hassanEquity.name),
        ]);
        return {
          replayed: true as const,
          settlement,
          accounts,
          gcSalesCashPayableAfterUsd: payableUsd,
          hassanEquityAfterUsd: new Decimal(hassanEquityUsd).toDecimalPlaces(2).toFixed(2),
          freshStartEquityCreditUsd: new Decimal(settlement.amountUsd).times(2).toFixed(2),
          voucher: replayed.voucher,
          entries: replayed.entries,
        };
      }

      // Keep any concurrent voucher writer from moving either capped balance
      // between the reads and this posting's commit.
      await tx.execute(sql`LOCK TABLE voucher_entries IN SHARE ROW EXCLUSIVE MODE`);

      const [gcSalesCashPayableUsd, hassanEquityCreditBalanceUsd] = await Promise.all([
        conservativePayable(tx, companyId, accounts.gcSalesCash.id, settlement.settlementDate),
        conservativeCreditBalance(
          tx,
          companyId,
          accounts.hassanEquity.id,
          accounts.hassanEquity.name,
          settlement.settlementDate
        ),
      ]);
      const plan = planGoldenCoastEquitySalesCashSettlement({
        settlement,
        gcSalesCashPayableUsd,
        hassanEquityCreditBalanceUsd,
      });
      const request = buildGoldenCoastEquitySalesCashPosting({
        plan,
        accounts: posting,
        settlementDigest,
        actor,
      });
      const posted = await postBalancedVoucherTx(tx, request, postingDependencies);
      return {
        replayed: posted.replayed,
        settlement,
        accounts,
        gcSalesCashPayableAfterUsd: plan.gcSalesCashPayableAfterUsd,
        hassanEquityAfterUsd: plan.hassanEquityAfterUsd,
        freshStartEquityCreditUsd: plan.freshStartEquityCreditUsd,
        voucher: posted.voucher,
        entries: posted.entries,
      };
    });

    res.status(outcome.replayed ? 200 : 201).json({
      ok: true,
      replayed: outcome.replayed,
      companyId,
      clientRequestId: outcome.settlement.clientRequestId,
      amountUsd: outcome.settlement.amountUsd,
      gcSalesCashPayableAfterUsd: outcome.gcSalesCashPayableAfterUsd,
      hassanEquityAfterUsd: outcome.hassanEquityAfterUsd,
      freshStartEquityCreditUsd: outcome.freshStartEquityCreditUsd,
      gcSalesCashAccountId: outcome.accounts.gcSalesCash.id,
      hassanEquityAccountId: outcome.accounts.hassanEquity.id,
      freshStartEquityAccountId: outcome.accounts.freshStartEquity.id,
      voucher: outcome.voucher,
      entries: outcome.entries,
    });
  } catch (error: unknown) {
    logger.error("Golden Coast equity sales-cash settlement failed", { error });
    if (respondKnownError(res, error)) return;
    sendHttpError(res, error);
  }
}

export function registerSpGoldenCoastEquitySalesCashSettlementRoutes(app: Express): void {
  app.get(
    "/api/sp/golden-coast/equity-sales-cash-settlement/readiness",
    privilegedReadRateLimit,
    requireAuth,
    requireNonPOS,
    (req, res) => void handleReadiness(req, res)
  );

  app.post(
    "/api/sp/golden-coast/equity-sales-cash-settlement",
    privilegedMutationRateLimit,
    equitySalesCashRequestBudget,
    requireAuth,
    requireNonPOS,
    validateRequest(equitySalesCashSettlementInput),
    (req, res) => void handleSettlement(req, res)
  );
}
