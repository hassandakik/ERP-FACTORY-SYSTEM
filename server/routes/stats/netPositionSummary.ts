import type { Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";

import { plusMoney, toMoney } from "../../lib/money";
import { isRentalRateRequiredError } from "../../services/rental/rentalPaymentRate";
// #3868 changed the canonical ERP period/reconciliation result. Keep the
// persisted basis explicit so a pre-3868 encrypted summary cannot be shown as
// though it were calculated by the current accounting rules.
export const OFFLINE_NET_POSITION_BASIS = "net-position-canonical-v3-3868" as const;

export function parseOfflineNetPositionSummaryQuery(query: Record<string, unknown>) {
  if (Object.keys(query).some((key) => !["currency", "toDate"].includes(key)) || query.currency !== "USD") return null;
  if (query.toDate === undefined) return { currency: "USD" as const };
  if (typeof query.toDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(query.toDate)) return null;
  const parsed = new Date(`${query.toDate}T00:00:00.000Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== query.toDate) return null;
  return { currency: "USD" as const, toDate: query.toDate };
}

export function projectOfflineNetPositionSummary(
  result: Record<string, unknown>,
  meta: { companyId: number; asOf: string },
  capturedAt = new Date().toISOString()
) {
  return {
    basisVersion: OFFLINE_NET_POSITION_BASIS,
    companyId: meta.companyId,
    currency: "USD" as const,
    asOf: meta.asOf,
    forUsTotal: result.forUsTotal,
    onUsTotal: result.onUsTotal,
    netPosition: result.netPosition,
    netPositionLabel: result.netPositionLabel,
    capturedAt,
  };
}

export type NetPositionProjector = typeof projectOfflineNetPositionSummary;

/**
 * Missing FX for a non-zero rental balance returns its structured rate error;
 * anything else is an unhandled 500.
 */
export function sendNetProfitError(res: Response, error: unknown): void {
  if (isRentalRateRequiredError(error)) {
    res.status(error.status).json({
      message: error.message,
      code: error.code,
      currency: error.currency,
      date: error.date,
    });
    return;
  }
  logger.error("[/api/stats/net-profit] Unhandled error:", { error });
  res.status(500).json({ message: getErrorMessage(error) });
}
export function calculateOwnersCapital(
  companyAccounts: ReadonlyArray<{ id: number; accountType: string | null; openingBalance: string | number | null }>,
  accountBalances: ReadonlyMap<number, { debit: number; credit: number }>
) {
  // Owner's Capital for backward compatibility
  const profitAccounts = companyAccounts.filter((acc) => acc.accountType === "Profit");
  let ownersCapital = 0;
  for (const acc of profitAccounts) {
    const opening = toMoney(acc.openingBalance);
    const balance = accountBalances.get(acc.id) || { debit: 0, credit: 0 };
    ownersCapital = plusMoney(ownersCapital, opening.plus(balance.credit).minus(balance.debit));
  }

  return ownersCapital;
}
