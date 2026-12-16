import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth, requireNonPOS } from "../../auth";
import { getMonetaryFxValuation } from "../../services/accounting/monetary-fx/monetaryFxValuationService";
import { loadNetPositionFxActivity } from "../../services/accounting/net-position-fx-activity/netPositionFxActivity";
import { getMonetaryFxHistoricalRatePreview } from "../../services/accounting/monetary-fx/monetaryFxHistoricalRatePreview";
import { MonetaryFxError } from "../../services/accounting/monetary-fx/monetaryFxRates";
import type { MonetaryNetPositionPayload } from "../../services/accounting/monetary-fx-report-overlay/monetaryFxReportOverlay";
import {
  getCashBankAccountSummary,
  getCashBankRevaluation,
} from "../../services/accounting/cash-bank-revaluation/cashBankRevaluationService";
import { translateCurrentNetPosition } from "./currentNetPositionTranslation";

/**
 * Registered from statsRoutes only to keep the top-level route registry small.
 * The account URLs deliberately live under /api/accounts so accounting users do
 * not need the separate Analytics-module permission to view cash/bank balances.
 */
export function registerStatsMultiCurrencyRoutes(app: Express) {
  // History drill-down shared by ERP and Factory Net Position. Factory scope is
  // the same pinned company the Factory Net Position report itself uses.
  // Read-only: never create a voucher for an unrealized FX presentation line.
  registerFxActivity(app);

  // Phase 5: audit-friendly effective rates for a selected company-local date.
  // Historical ACCOUNT balances remain booked at their original USD basis.
  // A rate from today must never be applied to today's balances and passed
  // off as a historical balance-sheet snapshot.
  app.get("/api/accounts/multi-currency/rates-as-of", requireAuth, requireNonPOS, async (req, res) => {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ code: "FX_COMPANY_INVALID", message: "No company selected" });
    const asOf = req.query.asOf;
    if (typeof asOf !== "string") {
      return res.status(400).json({ code: "FX_DATE_INVALID", message: "Provide asOf in YYYY-MM-DD format" });
    }
    res.setHeader("Cache-Control", "private, no-store");
    try {
      return res.json(await getMonetaryFxHistoricalRatePreview(companyId, asOf));
    } catch (error: unknown) {
      if (error instanceof MonetaryFxError) {
        return res.status(error.status).json({ code: error.code, message: error.message });
      }
      logger.error("Historical company FX rate preview failed", { companyId, error });
      return res.status(500).json({ code: "FX_AS_OF_PREVIEW_FAILED", message: getErrorMessage(error) });
    }
  });

  // Phase 2: read-only four-category valuation. This does NOT adjust report
  // totals yet; later phases will integrate uniquely attributed rows.
  app.get("/api/accounts/multi-currency/monetary-valuation", requireAuth, requireNonPOS, async (req, res) => {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });
    res.setHeader("Cache-Control", "private, no-store");
    try {
      return res.json(await getMonetaryFxValuation(companyId));
    } catch (error: unknown) {
      logger.error("Unable to calculate read-only monetary FX valuation", { companyId, error });
      return res.status(500).json({
        code: "MONETARY_FX_VALUATION_FAILED",
        message: getErrorMessage(error),
      });
    }
  });

  // Register before /api/stats/net-profit. Only the live, unfiltered ERP
  // snapshot is translated; historical/as-of views retain locked posted USD.
  // Group Net Position captures this wrapper too, keeping one projection.
  app.use(async (req, res, next) => {
    if (
      req.method !== "GET" ||
      req.path !== "/api/stats/net-profit" ||
      req.query.toDate ||
      req.query.inventoryReconciliation === "1"
    )
      return next();
    const companyId = req.session.currentCompanyId;
    // Mali uses booked FX in both live and dated management balances.
    if (!companyId || companyId === 9) return next();

    try {
      // Pure reporting valuation. No FX-REVAL vouchers are ever posted here.
      const valuation = await getMonetaryFxValuation(companyId);
      const originalJson = res.json.bind(res);
      res.json = ((payload: MonetaryNetPositionPayload) =>
        originalJson(translateCurrentNetPosition(payload, valuation))) as typeof res.json;
    } catch (error) {
      // A missing/out-of-scope rate cannot modify or corrupt the historical
      // book view. Keep it visible and report the skipped valuation.
      logger.error("Unable to prepare current monetary Net Position translation", {
        companyId,
        error,
      });
    }
    return next();
  });

  app.get("/api/accounts/multi-currency/cash-bank-revaluation", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });
      return res.json(await getCashBankRevaluation(companyId));
    } catch (error: unknown) {
      logger.error("Multi-currency cash/bank revaluation failed:", {
        error: error,
      });
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/accounts/multi-currency/:kind/:id", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return res.status(400).json({ message: "No company selected" });

      const kind = req.params.kind;
      if (kind !== "ledger" && kind !== "bank") {
        return res.status(400).json({ message: "Account kind must be ledger or bank" });
      }
      const accountId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(accountId) || accountId <= 0) {
        return res.status(400).json({ message: "Invalid account ID" });
      }

      const summary = await getCashBankAccountSummary(companyId, kind, accountId);
      if (!summary) return res.status(404).json({ message: "Cash/bank account not found" });
      return res.json(summary);
    } catch (error: unknown) {
      logger.error("Multi-currency account summary failed:", {
        error: error,
      });
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

function registerFxActivity(app: Express) {
  app.get("/api/accounts/multi-currency/fx-activity", requireAuth, requireNonPOS, async (req, res) => {
    // ERP Accounts scope only. Factory uses /api/factory/net-position/fx-activity,
    // which is governed by Factory Net Position's own page permission.
    const companyId = req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });
    res.setHeader("Cache-Control", "private, no-store");
    try {
      return res.json(
        await loadNetPositionFxActivity({
          companyId,
          factory: false,
          from: req.query.from,
          to: req.query.to,
          view: req.query.view,
          sourceKey: req.query.sourceKey,
        })
      );
    } catch (error) {
      if (error instanceof Error && /Invalid history date|History start date|Invalid FX history/.test(error.message)) {
        return res.status(400).json({ message: error.message });
      }
      logger.error("FX history evidence failed", { companyId, error });
      return res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
