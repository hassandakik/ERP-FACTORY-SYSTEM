/**
 * Company-scoped ERP exchange rate routes.
 *
 * ERP stores foreign currency per one accounting-base currency unit
 * (for Zambia: 1 USD = N ZMW). Factory rateToUsd uses the inverse direction.
 * A rate save never changes historical vouchers or native amounts. It is
 * followed by one automatic FX revaluation Journal that brings the USD value
 * of foreign-currency cash/bank, customer and loan balances to the new rate
 * (services/accounting/fxRevaluationPosting.ts).
 */
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { getErrorMessage } from "../../lib/httpHandlers";
import { validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { getCompanyBusinessDate } from "../../lib/dateUtils";
import { insertExchangeRateSchema } from "@shared/schema";
import { normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import { companyRateValueSchema, companyRateDateSchema } from "@shared/companyRatePolicy";
import { saveCompanyExchangeRate } from "../../services/accounting/exchange-rate-writes/exchangeRateWrites";
import { invalidateCompanyFxRateCachesEverywhere } from "../../services/accounting/invalidateCompanyFxRateCaches";
import { MonetaryFxError } from "../../services/accounting/monetary-fx/monetaryFxRates";
import { rateSaveAccess, rateSaveRefusal, revalueAfterRateSave } from "./exchangeRateSaveSteps";
import { apiError } from "@shared/i18n/serverMessages";
import { getSessionUserId } from "../../lib/requestContext";

// Shape only: the handler still parses with insertExchangeRateSchema (rate and date rules)
// and answers its own "Validation error". `daily` marks the daily popup's save.
const saveExchangeRateInput = {
  // activeRateCompanyId() answers a companyId other than the active company with 403.
  query: z.strictObject({ companyId: z.string().optional() }),
  body: z.strictObject({
    fromCurrency: z.string(),
    toCurrency: z.string(),
    rate: z.string(),
    effectiveDate: z.string(),
    daily: z.boolean().optional(),
  }),
} satisfies RequestSchemas;

type CompanyCurrencyPair = { fromCurrency: string; toCurrency: string };

function activeRateCompanyId(req: Request, res: Response): number | null {
  const active = Number(req.session.currentCompanyId);
  if (!Number.isSafeInteger(active) || active <= 0) {
    res.status(400).json({ message: "Company not selected" });
    return null;
  }
  // Rates are current-company data, including for Developer. Never resolve a
  // rate using a different companyId while the session is on Mali or Zambia.
  const requested = req.query.companyId;
  if (requested !== undefined && (typeof requested !== "string" || requested !== String(active))) {
    res.status(403).json({
      code: "EXCHANGE_RATE_COMPANY_MISMATCH",
      message: "Switch to the requested company before accessing its exchange rates.",
    });
    return null;
  }
  return active;
}

function configuredRatePair(company: {
  baseCurrency?: string | null;
  displayCurrency?: string | null;
}): CompanyCurrencyPair | null {
  if (!company.baseCurrency || !company.displayCurrency || company.displayCurrency === "none") return null;
  const fromCurrency = normalizeAccountingCurrencyAlias(company.baseCurrency);
  const toCurrency = normalizeAccountingCurrencyAlias(company.displayCurrency);
  return fromCurrency && toCurrency && fromCurrency !== toCurrency ? { fromCurrency, toCurrency } : null;
}

function requestedPairMatches(
  req: Request,
  res: Response,
  configured: CompanyCurrencyPair | null,
  requirePair = false
): CompanyCurrencyPair | null {
  const from = req.query.fromCurrency;
  const to = req.query.toCurrency;
  if (from === undefined && to === undefined && !requirePair) return configured;
  if (typeof from !== "string" || typeof to !== "string") {
    res.status(400).json({ message: "Both fromCurrency and toCurrency are required." });
    return null;
  }
  if (
    !configured ||
    normalizeAccountingCurrencyAlias(from) !== configured.fromCurrency ||
    normalizeAccountingCurrencyAlias(to) !== configured.toCurrency
  ) {
    res.status(400).json({
      code: "EXCHANGE_RATE_PAIR_MISMATCH",
      message: "Exchange-rate pair does not match the active company's configured currencies.",
    });
    return null;
  }
  return configured;
}

function validRateRow<T extends { rate: string }>(row: T | null | undefined): row is T {
  return !!row && companyRateValueSchema.safeParse(String(row.rate)).success;
}

/** An asOf query value that is present but not a valid YYYY-MM-DD date. */
function isInvalidRateAsOf(asOf: Request["query"][string]) {
  return asOf !== undefined && (typeof asOf !== "string" || !companyRateDateSchema.safeParse(asOf).success);
}

/**
 * A company with a configured display currency may only save that pair
 * (Mali USD/CFA, Zambia USD/ZMW). A company without one keeps the original
 * contract: any pair quoted against its own accounting base.
 */
function saveableRatePair(
  company: { baseCurrency?: string | null; displayCurrency?: string | null },
  data: { fromCurrency: string; toCurrency: string }
) {
  const configured = configuredRatePair(company);
  const requestedFrom = normalizeAccountingCurrencyAlias(data.fromCurrency);
  const requestedTo = normalizeAccountingCurrencyAlias(data.toCurrency);
  const pair: CompanyCurrencyPair | null =
    configured ??
    (requestedFrom === normalizeAccountingCurrencyAlias(company.baseCurrency || "USD") && requestedFrom !== requestedTo
      ? { fromCurrency: requestedFrom, toCurrency: requestedTo }
      : null);
  return { pair, requested: { fromCurrency: requestedFrom, toCurrency: requestedTo } };
}

export function registerExchangeRateRoutes(app: Express) {
  app.get("/api/exchange-rates/check-today", requireAuth, async (req, res) => {
    try {
      const companyId = activeRateCompanyId(req, res);
      if (companyId === null) return;
      const company = await storage.getCompanyById(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      const settings = await storage.getCompanySettings(companyId);
      const today = getCompanyBusinessDate(settings?.timezone);
      const pair = configuredRatePair(company);
      if (!pair) return res.json({ hasRate: true, today, latestRate: null });

      const latestRate = await storage.getLatestExchangeRate(companyId, pair.fromCurrency, pair.toCurrency, today);
      if (!validRateRow(latestRate)) {
        // Invalid/missing historic rate is not a usable rate for a new sale.
        return res.json({ hasRate: false, today, latestRate: null, missingRate: true });
      }
      const effectiveDate =
        typeof latestRate.effectiveDate === "string"
          ? latestRate.effectiveDate.slice(0, 10)
          : new Date(latestRate.effectiveDate).toISOString().slice(0, 10);
      res.json({ hasRate: effectiveDate === today, latestRate, today, missingRate: false });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Full history defaults to the active company; an optional pair filter is
  // always checked against its configured pair to prevent cross-pair reads.
  app.get("/api/exchange-rates", requireAuth, async (req, res) => {
    try {
      const companyId = activeRateCompanyId(req, res);
      if (companyId === null) return;
      const company = await storage.getCompanyById(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      const configured = configuredRatePair(company);
      const hasPairFilter = req.query.fromCurrency !== undefined || req.query.toCurrency !== undefined;
      const pair = hasPairFilter ? requestedPairMatches(req, res, configured, true) : null;
      if (hasPairFilter && !pair) return;
      const rates = await storage.getExchangeRates(companyId);
      res.json(
        pair
          ? rates.filter(
              (rate) =>
                normalizeAccountingCurrencyAlias(rate.fromCurrency) === pair.fromCurrency &&
                normalizeAccountingCurrencyAlias(rate.toCurrency) === pair.toCurrency
            )
          : rates
      );
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/exchange-rates/latest", requireAuth, async (req, res) => {
    try {
      const companyId = activeRateCompanyId(req, res);
      if (companyId === null) return;
      const company = await storage.getCompanyById(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      const pair = requestedPairMatches(req, res, configuredRatePair(company), true);
      if (!pair) return;
      const asOf = req.query.asOf;
      if (isInvalidRateAsOf(asOf)) {
        return res
          .status(400)
          .json({ code: "EXCHANGE_RATE_DATE_INVALID", message: "Use a valid YYYY-MM-DD asOf date." });
      }
      const settings = await storage.getCompanySettings(companyId);
      const businessDate = getCompanyBusinessDate(settings?.timezone);
      if (typeof asOf === "string" && asOf > businessDate) {
        return res.status(400).json({
          code: "EXCHANGE_RATE_FUTURE_DATE",
          message: "Cannot use a future-dated company rate for POS sales.",
        });
      }
      const rate =
        typeof asOf === "string"
          ? await storage.getExchangeRateForDate(companyId, pair.fromCurrency, pair.toCurrency, asOf)
          : await storage.getLatestExchangeRate(companyId, pair.fromCurrency, pair.toCurrency, businessDate);
      res.json(validRateRow(rate) ? rate : null);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  // Atomic audited save. Admin/Owner/Developer may save any date. Every other
  // writing role (POS, Manager, ...) may set or change TODAY's rate; whoever
  // saves it last sets it for the whole company. View Only / Create Only and
  // view-only POS users never save.
  // The server chooses the active company; the caller cannot inject a rate
  // into a different company or an unconfigured pair.
  app.post("/api/exchange-rates", requireAuth, validateRequest(saveExchangeRateInput), async (req, res) => {
    try {
      const access = rateSaveAccess(req.user?.role, req.session.posViewOnly);
      if (!access) {
        return res.status(403).json(apiError("ROLE_FORBIDDEN"));
      }
      const { isRateEditor } = access;
      const companyId = activeRateCompanyId(req, res);
      if (companyId === null) return;
      const company = await storage.getCompanyById(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      const parsed = insertExchangeRateSchema.safeParse({ ...req.body, companyId });
      if (!parsed.success) {
        return res.status(400).json({ message: "Validation error", errors: parsed.error.issues });
      }
      const { pair, requested } = saveableRatePair(company, parsed.data);
      if (!pair)
        return res.status(409).json({
          code: "EXCHANGE_RATE_NOT_CONFIGURED",
          message:
            "Rates are quoted against the company's accounting base currency; enable a display currency to use a fixed pair.",
        });
      const settings = await storage.getCompanySettings(companyId);
      const businessDate = getCompanyBusinessDate(settings?.timezone);
      const refusal = rateSaveRefusal({
        daily: req.body?.daily,
        effectiveDate: parsed.data.effectiveDate,
        businessDate,
        isRateEditor,
        requested,
        pair,
      });
      if (refusal) return res.status(refusal.status).json(refusal.body);
      const { fromCurrency, toCurrency } = requested;

      const rate = await saveCompanyExchangeRate(
        { userId: getSessionUserId(req), username: req.session.username || "unknown", companyId },
        { fromCurrency, toCurrency, rate: parsed.data.rate, effectiveDate: parsed.data.effectiveDate }
      );
      // This runs AFTER the audited rate transaction commits: no invalidation
      // on validation failures or rolled-back writes. All consumers (Settings,
      // daily popup, API clients) share this one backend event.
      invalidateCompanyFxRateCachesEverywhere(companyId);
      const fxRevaluation = await revalueAfterRateSave(companyId, req.session, requested, parsed);
      res.setHeader("Cache-Control", "private, no-store");
      res.json({ ...rate, fxRevaluation });
    } catch (error: unknown) {
      if (error instanceof MonetaryFxError) {
        return res.status(error.status).json({ code: error.code, message: error.message });
      }
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
