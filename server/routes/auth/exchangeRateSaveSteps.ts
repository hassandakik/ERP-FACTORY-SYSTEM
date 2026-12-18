// Extracted from ./exchangeRateRoutes.ts (who may save a rate, for which date and pair, and the revaluation after it).
import type { Request } from "express";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { getErrorMessage } from "../../lib/httpHandlers";
import { postFxRevaluation, type FxRevaluationResult } from "../../services/accounting/fxRevaluationPosting";
import { invalidateCompanyFxRateCachesEverywhere } from "../../services/accounting/invalidateCompanyFxRateCaches";
import { logger } from "../../lib/logger";
import { isExistingRecordReadOnlyRole } from "@shared/createOnlyRolePolicy";
import { isPrivilegedRole } from "../../lib/privilegedRoles";
import { defined } from "@shared/defined";

/** Roles that may save a rate for any date and replace an existing one. */

type CurrencyPair = { fromCurrency: string; toCurrency: string };

/**
 * Admin/Owner/Developer may save any date; every other writing role may set
 * today's rate. View Only / Create Only and view-only POS users never save
 * (null).
 */
export function rateSaveAccess(role: string | undefined, posViewOnly: boolean | undefined) {
  if (!role || isExistingRecordReadOnlyRole(role) || posViewOnly) {
    return null;
  }
  return { isRateEditor: isPrivilegedRole(role) };
}

/** The date and pair checks of a save, in order; returns the refusal or null. */
export function rateSaveRefusal(check: {
  daily: unknown;
  effectiveDate: string;
  businessDate: string;
  isRateEditor: boolean;
  requested: CurrencyPair;
  pair: CurrencyPair;
}): { status: 400 | 403 | 409; body: Record<string, unknown> } | null {
  const { daily, effectiveDate, businessDate, isRateEditor, requested, pair } = check;
  // Daily popup submissions must be dated TODAY in the company's own
  // timezone, even if the popup remained open past midnight. The
  // historical rate settings form may intentionally save another date.
  if (daily === true && effectiveDate !== businessDate) {
    return {
      status: 409,
      body: {
        code: "EXCHANGE_RATE_BUSINESS_DATE_CHANGED",
        message: "The company's business date changed. Reload the daily rate prompt before saving.",
        today: businessDate,
      },
    };
  }
  // A non-editor only ever sets or changes today's rate; past and future
  // dates stay with Admin/Owner/Developer.
  if (!isRateEditor && effectiveDate !== businessDate) {
    return { status: 403, body: { message: "Forbidden" } };
  }
  if (requested.fromCurrency !== pair.fromCurrency || requested.toCurrency !== pair.toCurrency) {
    return {
      status: 400,
      body: {
        code: "EXCHANGE_RATE_PAIR_MISMATCH",
        message: "Only the active company's configured currency pair can be updated.",
      },
    };
  }
  return null;
}

/**
 * The saved rate stands on its own. The revaluation journal that follows
 * it (cash and bank, customers, loans at the new rate) is a second
 * transaction: if it cannot be posted the rate is still saved and the
 * reason is returned, never a failed save.
 */
export async function revalueAfterRateSave(
  companyId: number,
  session: Request["session"],
  saved: CurrencyPair,
  parsed: { data: { rate: string; effectiveDate: string } }
) {
  const { fromCurrency, toCurrency } = saved;
  let fxRevaluation: FxRevaluationResult | { status: "failed"; reason: string };
  try {
    fxRevaluation = await postFxRevaluation({
      companyId,
      actor: { userId: defined(session.userId, "session user id"), username: session.username || "unknown" },
      reason: `Exchange rate saved: 1 ${fromCurrency} = ${parsed.data.rate} ${toCurrency} from ${parsed.data.effectiveDate}`,
    });
    if (fxRevaluation.status === "posted") {
      invalidateCompanyFxRateCachesEverywhere(companyId);
      notifyErpCommitted(
        "ERP_FX_REVALUATION_POSTED",
        companyId,
        "voucher",
        fxRevaluation.voucherId,
        session.userId,
        String(fxRevaluation.voucherId),
        "ERP FX revaluation posted"
      );
    }
  } catch (revaluationError: unknown) {
    logger.error("Automatic FX revaluation failed after rate save:", { error: revaluationError });
    fxRevaluation = { status: "failed", reason: getErrorMessage(revaluationError) };
  }
  return fxRevaluation;
}
