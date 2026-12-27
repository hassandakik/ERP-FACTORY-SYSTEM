import type { Express, Request, Response } from "express";

import { requireAuth, requireNonPOS } from "../../../auth";
import { db } from "../../../db";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { privilegedMutationRateLimit, privilegedReadRateLimit } from "../../../middleware/privilegedEndpointSecurity";

import { parseGoldenCoastEquitySalesCashInput } from "../../../services/accounting/golden-coast-equity-sales-cash-settlement/goldenCoastEquitySalesCashSettlement";

import { requireGoldenCoastCompany } from "../requireGoldenCoastCompany";
import { actorFromRequest } from "./spGoldenCoastEquitySalesCashSettlementRoutesCreditBalance";
import { equitySalesCashRequestBudget } from "../../../services/sp/golden-coast-equity-sales-cash-settlement/spGoldenCoastEquitySalesCashSettlementCreditBalance";
import { respondKnownError, handleReadiness } from "./spGoldenCoastEquitySalesCashSettlementRoutesHelpers";
import { validateRequest } from "../../../lib/validateRequest";
import { equitySalesCashSettlementInput } from "../../../services/sp/golden-coast-equity-sales-cash-settlement/equitySalesSettlementReplay";
import { settleEquitySalesCash } from "../../../services/sp/golden-coast-equity-sales-cash-settlement/settleEquitySalesCash";

async function handleSettlement(req: Request, res: Response): Promise<void> {
  try {
    const companyId = await requireGoldenCoastCompany(db, req, res, "GC_EQUITY_SALES_CASH_NOT_CONFIGURED");
    if (!companyId) return;
    const settlement = parseGoldenCoastEquitySalesCashInput({ companyId, body: req.body });
    const actor = actorFromRequest(req);

    const outcome = await settleEquitySalesCash({ companyId, settlement, actor });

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
