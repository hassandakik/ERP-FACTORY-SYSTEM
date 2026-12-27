import { apiError } from "@shared/i18n/serverMessages";
import type { Express, NextFunction, Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { spProfitSplits } from "@shared/schema";
import { getLatestSpProfitCorrection, isDeveloperForProfitCorrection } from "../shared/spProfitManualCorrections";
import { requireAuth, requireNonPOS } from "../../../auth";
import { db } from "../../../db";
import { releaseDebtEnglish } from "../../../i18n/finalCloseoutEnglish";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { resultRows } from "../../../lib/queryResult";
import { privilegedMutationRateLimit, privilegedReadRateLimit } from "../../../middleware/privilegedEndpointSecurity";
import { isGoldenCoastCompany } from "../../../services/sp/golden-coast-cutover-fifo/spGoldenCoastCutoverFifoHelpers";
import { requireSpCompany } from "../spHelpers";
import { phase11RequestBudget } from "../../../services/sp/golden-coast-monthly-close/salesItemsPeriodActivity";
import { buildPlan, readiness, respondKnownError } from "./spGoldenCoastMonthlyCloseRoutesReadiness";
import { closeMonth, PERIOD_RE, TARGET_RE } from "./spGoldenCoastMonthlyCloseRoutesCloseMonth";
import { z } from "zod";
import { validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { amountish, spWriteFields } from "../request-schemas/spRequestSchemas";
import { postProfitCorrection } from "../../../services/sp/golden-coast-monthly-close/postProfitCorrection";

function requireDeveloperProfitEdit(req: Request, res: Response): boolean {
  if (!isDeveloperForProfitCorrection(req)) {
    res.status(403).json({ code: "SP_DEVELOPER_ONLY", message: "Developer access required" });
    return false;
  }
  return true;
}

async function readProfitCorrection(req: Request, res: Response): Promise<void> {
  try {
    if (!requireDeveloperProfitEdit(req, res)) return;
    const companyId = await requireSpCompany(req, res);
    if (!companyId) return;
    if (!(await isGoldenCoastCompany(db, companyId))) {
      res.status(409).json(apiError("GOLDEN_COAST_CORRECTION_ONLY"));
      return;
    }
    const periodMonth = String(req.query.periodMonth ?? "");
    if (!PERIOD_RE.test(periodMonth)) {
      res.status(400).json({ message: "Select a valid month in YYYY-MM format" });
      return;
    }
    const { plan } = await buildPlan(db, companyId, { periodMonth, clientRequestId: "developer-preview" }, false);
    const latest = await getLatestSpProfitCorrection(db, companyId, periodMonth);
    const history = resultRows(
      await db.execute(sql`
      SELECT id, target_net_profit, original_net_profit, reason, actor_name, created_at
      FROM sp_profit_manual_corrections
      WHERE company_id = ${companyId} AND period_month = ${periodMonth}
      ORDER BY id DESC LIMIT 25
    `)
    ).map((item) => ({
      id: Number(item.id),
      targetNetProfit: String(item.target_net_profit),
      originalNetProfit: String(item.original_net_profit),
      reason: String(item.reason),
      actorName: item.actor_name == null ? null : String(item.actor_name),
      createdAt: String(item.created_at),
    }));
    const [closed] = await db
      .select({ id: spProfitSplits.id })
      .from(spProfitSplits)
      .where(and(eq(spProfitSplits.companyId, companyId), eq(spProfitSplits.periodMonth, periodMonth)))
      .limit(1);
    const rawNet = new Decimal(plan.netProfitLossUsd);
    const adjustedNet = latest ? new Decimal(latest.targetNetProfit) : rawNet;
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      periodMonth,
      sourceNetProfit: rawNet.toFixed(2),
      effectiveNetProfit: adjustedNet.toFixed(2),
      adjustment: adjustedNet.minus(rawNet).toFixed(2),
      correction: latest,
      history,
      finalized: Boolean(closed),
    });
  } catch (error) {
    logger.error("Developer SP profit correction read failed", { error });
    if (respondKnownError(res, error)) return;
    sendHttpError(res, error);
  }
}

async function writeProfitCorrection(req: Request, res: Response): Promise<void> {
  try {
    if (!requireDeveloperProfitEdit(req, res)) return;
    const companyId = await requireSpCompany(req, res);
    if (!companyId) return;
    if (!(await isGoldenCoastCompany(db, companyId))) {
      res.status(409).json(apiError("GOLDEN_COAST_MANUAL_CORRECTION_ONLY"));
      return;
    }
    const periodMonth = String(req.body?.periodMonth ?? "");
    const rawTarget = String(req.body?.targetNetProfit ?? "").trim();
    const reason = String(req.body?.reason ?? "").trim();
    if (invalidPeriodOrTarget(periodMonth, rawTarget) || reason.length < 5 || reason.length > 500) {
      res.status(400).json({
        message: "Valid month, final profit with at most 2 decimals, and a 5–500 character reason are required",
      });
      return;
    }
    const target = new Decimal(rawTarget).toFixed(2);
    const actorId = String(req.user?.id ?? req.session.userId ?? "");
    if (!actorId) {
      res.status(403).json({ message: "Authenticated developer identity required" });
      return;
    }
    const saved = await postProfitCorrection({
      companyId,
      periodMonth,
      target,
      reason,
      actorId,
      sessionUsername: req.session.username,
      requestUsername: req.user?.username,
    });
    res.setHeader("Cache-Control", "private, no-store");
    res.json(saved);
  } catch (error) {
    logger.error("Developer SP profit correction save failed", { error });
    if (respondKnownError(res, error)) return;
    sendHttpError(res, error);
  }
}

async function retireLegacyGoldenCoastProfitSplit(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const companyId = await requireSpCompany(req, res);
    if (!companyId) return;
    if (!(await isGoldenCoastCompany(db, companyId))) {
      next();
      return;
    }
    res.status(409).json({
      code: "GC_PHASE11_LEGACY_PROFIT_SPLIT_RETIRED",
      message: releaseDebtEnglish(
        "Golden Coast profit splits must use the Phase 11 ledger-derived monthly close; client-supplied profit totals are retired."
      ),
    });
  } catch (error: unknown) {
    next(error);
  }
}

// Read by writeProfitCorrection.
const profitCorrectionInput = {
  body: z.strictObject({
    ...spWriteFields,
    periodMonth: z.string().optional(),
    targetNetProfit: amountish.nullable().optional(),
  }),
} satisfies RequestSchemas;

// Read by parseGoldenCoastPhase11CloseInput.
const monthlyCloseInput = {
  body: z.strictObject({
    ...spWriteFields,
    periodMonth: z.string().optional(),
    reference: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

export function registerSpGoldenCoastPhase11MonthlyCloseRoutes(app: Express) {
  app.get(
    "/api/sp/golden-coast/profit-correction",
    privilegedReadRateLimit,
    requireAuth,
    requireNonPOS,
    readProfitCorrection
  );
  app.post(
    "/api/sp/golden-coast/profit-correction",
    privilegedMutationRateLimit,
    phase11RequestBudget,
    requireAuth,
    requireNonPOS,
    validateRequest(profitCorrectionInput),
    writeProfitCorrection
  );
  app.get(
    "/api/sp/golden-coast/phase11/profit-splits/monthly-close/readiness",
    privilegedReadRateLimit,
    requireAuth,
    requireNonPOS,
    readiness
  );
  app.post(
    "/api/sp/golden-coast/phase11/profit-splits/monthly-close",
    privilegedMutationRateLimit,
    phase11RequestBudget,
    requireAuth,
    requireNonPOS,
    validateRequest(monthlyCloseInput),
    closeMonth
  );
  app.post(
    "/api/sp/profit-splits",
    privilegedMutationRateLimit,
    phase11RequestBudget,
    requireAuth,
    retireLegacyGoldenCoastProfitSplit
  );
}

function invalidPeriodOrTarget(periodMonth: string, rawTarget: string) {
  return !PERIOD_RE.test(periodMonth) || !TARGET_RE.test(rawTarget);
}
