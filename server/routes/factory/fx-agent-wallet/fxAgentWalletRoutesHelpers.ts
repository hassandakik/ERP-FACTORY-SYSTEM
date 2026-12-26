// Extracted from ./fxAgentWalletRoutes.ts
import type { Request } from "express";
import { db } from "../../../db";
import { latestQuote } from "../../../services/fx/exchangeRateService";
import { getClientDate } from "../../../lib/dateUtils";
import { toMoney } from "../../../lib/money";
import { PRIVILEGED_ROLE_LIST } from "../../../lib/privilegedRoles";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

export const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const ROLES = PRIVILEGED_ROLE_LIST;

export function company(req: Request) {
  return Number(resolveActiveCompanyId(req) || 0);
}

export function positive(value: unknown): string {
  const v = String(value ?? "");
  if (!/^\d+(?:\.\d{1,6})?$/.test(v) || toMoney(v).lte(0)) throw new Error("Positive amount required (max 6 decimals)");
  return v;
}

export function rate(value: unknown): string {
  const v = String(value ?? "");
  if (!/^\d+(?:\.\d{1,10})?$/.test(v) || toMoney(v).lte(0)) throw new Error("Enter a positive USD-per-EUR rate");
  return v;
}

export function dateOf(req: Request): string {
  const date = String(req.body?.date ?? getClientDate(req));
  if (!DATE.test(date) || date > getClientDate(req)) throw new Error("Date must not be in the future");
  return date;
}

export async function configRate(cid: number, date: string) {
  // The latest manual EUR rate (USD per EUR) dated on or before the day, from the one rate store (audit 4.5).
  const quote = await latestQuote(db, {
    companyId: cid,
    store: "factory",
    quotedCurrency: "EUR",
    sources: ["manual"],
    onOrBefore: date,
  });
  return quote?.storedRate ? quote.storedRate : null;
}
