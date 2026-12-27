// Extracted from ./spGoldenCoastEquitySalesCashSettlementRoutes.ts
import type { Request, Response } from "express";
import Decimal from "decimal.js";
import { db } from "../../../db";
import { sendHttpError } from "../../../lib/httpHandlers";
import { knownError, knownErrorReply } from "../../../lib/knownErrorReply";
import { logger } from "../../../lib/logger";
import { PostingValidationError } from "../../../services/accounting/centralPostingEngine";
import {
  GOLDEN_COAST_EQUITY_SALES_CASH_SOURCE_TYPE,
  GoldenCoastEquitySalesCashError,
} from "../../../services/accounting/golden-coast-equity-sales-cash-settlement/goldenCoastEquitySalesCashSettlement";
import { requireGoldenCoastCompany } from "../requireGoldenCoastCompany";
import {
  GoldenCoastEquitySalesCashRouteError,
  conservativePayable,
  creditBalance,
  resolveAccounts,
} from "../../../services/sp/golden-coast-equity-sales-cash-settlement/spGoldenCoastEquitySalesCashSettlementCreditBalance";

export const respondKnownError = knownErrorReply(
  [
    knownError(GoldenCoastEquitySalesCashRouteError),
    knownError(GoldenCoastEquitySalesCashError, {
      conflicts: [
        "GC_EQUITY_SALES_CASH_EXCEEDS_PAYABLE",
        "GC_EQUITY_SALES_CASH_EXCEEDS_EQUITY",
        "GC_EQUITY_SALES_CASH_BALANCE_INVALID",
      ],
    }),
    knownError(PostingValidationError, { status: 400 }),
  ],
  { closedPeriod: true }
);

export async function handleReadiness(req: Request, res: Response): Promise<void> {
  try {
    const companyId = await requireGoldenCoastCompany(db, req, res, "GC_EQUITY_SALES_CASH_NOT_CONFIGURED");
    if (!companyId) return;
    const accounts = await resolveAccounts(db, companyId);
    const [payableUsd, hassanEquityUsd, freshStartEquityUsd] = await Promise.all([
      conservativePayable(db, companyId, accounts.gcSalesCash.id),
      creditBalance(db, companyId, accounts.hassanEquity.id, accounts.hassanEquity.name),
      creditBalance(db, companyId, accounts.freshStartEquity.id, accounts.freshStartEquity.name),
    ]);
    const hassanEquity = new Decimal(hassanEquityUsd).toDecimalPlaces(2);
    // One input drives both debits, so the settleable amount is whichever of
    // the two credit-normal balances runs out first.
    const maxSettlementUsd = Decimal.max(Decimal.min(new Decimal(payableUsd), hassanEquity), 0).toFixed(2);

    res.json({
      ready: new Decimal(maxSettlementUsd).gt(0),
      companyId,
      gcSalesCashAccount: accounts.gcSalesCash,
      hassanEquityAccount: accounts.hassanEquity,
      freshStartEquityAccount: accounts.freshStartEquity,
      payableSalesCashUsd: payableUsd,
      availableHassanEquityUsd: hassanEquity.toFixed(2),
      freshStartEquityUsd: new Decimal(freshStartEquityUsd).toDecimalPlaces(2).toFixed(2),
      maxSettlementUsd,
      sourceType: GOLDEN_COAST_EQUITY_SALES_CASH_SOURCE_TYPE,
    });
  } catch (error: unknown) {
    logger.error("Golden Coast equity sales-cash readiness failed", { error });
    if (respondKnownError(res, error)) return;
    sendHttpError(res, error);
  }
}
