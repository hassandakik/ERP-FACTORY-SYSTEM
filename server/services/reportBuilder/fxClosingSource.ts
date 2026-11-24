import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { loadMonetaryMasters, loadNativeMovements } from "../accounting/monetaryFxValuationService";
import { buildMonetaryFxValuationResult } from "../accounting/monetaryFxValuationServiceResult";
import { canonicalMonetaryCurrency } from "../accounting/monetaryFxValuationCore";
import { datedMonetaryRateTx, MonetaryFxError, type MonetaryRate } from "../accounting/monetaryFxRates";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { readMixedAccountBalances } from "./accountBalanceSource";
import { ReportSourceError, type ReportSourceDescriptor, type ReportSourceRequest, type ReportSourceRow } from "@shared/reportBuilder/dataSources";

export const FX_CLOSING_DESCRIPTOR: ReportSourceDescriptor = {
  id: "account-fx-closing", label: "Monetary closing balances (native or dated USD)", basis: "monetary-closing",
  notes: "Closing only. Eligible cash/bank/customer/loan accounts under existing monetary valuation policy. Original and posted USD are distinct bases; no journal writes.",
  columns: [
    { key: "companyId", type: "integer", nullable: false }, { key: "recordId", type: "integer", nullable: false },
    { key: "kind", type: "text", nullable: false }, { key: "name", type: "text", nullable: false },
    { key: "currency", type: "text", nullable: false }, { key: "bookCurrency", type: "text", nullable: false },
    { key: "valuationMode", type: "text", nullable: false }, { key: "valuationDate", type: "date", nullable: false },
    { key: "closing", type: "decimal", nullable: false }, { key: "bookClosingUsd", type: "decimal", nullable: false },
    { key: "historicalBaseUsd", type: "decimal", nullable: false },
    { key: "nativeBalances", type: "text", nullable: false }, { key: "rateEvidence", type: "text", nullable: false },
  ],
};
const fail = (message: string): never => { throw new ReportSourceError("SOURCE_CONTRACT", message); };
const D = Decimal.clone({ precision: 100, rounding: Decimal.ROUND_HALF_UP });
export function validateDatedQuote(quote: MonetaryRate | null, currency: string, day: string, maxAge: number): MonetaryRate {
  if (!quote || quote.currency !== currency || quote.baseCurrency !== "USD" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(quote.effectiveDate) || quote.effectiveDate > day ||
      (currency !== "USD" && (quote.source === "IDENTITY" || !Number.isSafeInteger(quote.rateId) || Number(quote.rateId) <= 0))) {
    return fail("Missing, future or invalid stored FX rate");
  }
  const date = Date.parse(quote.effectiveDate + "T00:00:00Z");
  const age = (Date.parse(day + "T00:00:00Z") - date) / 86400000;
  if (!Number.isFinite(age) || new Date(date).toISOString().slice(0, 10) !== quote.effectiveDate || age < 0 || age > maxAge) {
    return fail("Stored FX rate exceeds allowed age");
  }
  const rate = quote.source === "DIRECT_RECORDED" ? quote.rateUnitPerBase : quote.rateBasePerUnit;
  if (!/^\d+(\.\d+)?$/.test(rate) || !new D(rate).gt(0)) return fail("Invalid stored FX rate");
  return quote;
}
export function translateClosing(native: Record<string, string>, quotes: ReadonlyMap<string, MonetaryRate>): string {
  let total = new D(0);
  for (const [currency, raw] of Object.entries(native)) {
    if (canonicalMonetaryCurrency(currency) !== currency || !/^-?\d+(\.\d+)?$/.test(raw) || raw.length > 60) return fail("Invalid native monetary evidence");
    const amount = new D(raw);
    if (currency === "USD") { total = total.plus(amount); continue; }
    const quote = quotes.get(currency);
    if (!quote) return fail("Missing stored rate for native balance");
    total = total.plus(quote.source === "DIRECT_RECORDED" ? amount.div(quote.rateUnitPerBase) : amount.times(quote.rateBasePerUnit));
  }
  return total.toDecimalPlaces(6).toFixed(6);
}

/** Runs inside the existing report MVCC transaction. Scope-changing legacy rate
 * helper is bracketed with restoration; exceptions abort the entire capture.
 */
export async function readFxClosing(tx: DbTransaction, request: ReportSourceRequest, companyId: number, checkpoint: () => void): Promise<ReportSourceRow[]> {
  const config = request.fxClosing;
  const day = request.asOf;
  const selections = request.accountSelections?.filter((a) => a.companyId === companyId);
  if (!config || !day || !selections?.length) return fail("Missing explicit FX selection");
  const before = await tx.execute<{ scope: string }>(sql`SELECT current_setting('app.current_company_id', true) AS scope`);
  const previous = before.rows[0]?.scope;
  if (!previous || !/^\d+$/.test(previous)) return fail("Missing report tenant scope");
  await assertTransactionCompanyScope(tx, companyId);
  const [company] = (await tx.execute<{ base: string | null }>(sql`SELECT base_currency AS base FROM companies WHERE id = ${companyId}`)).rows;
  if (!company || canonicalMonetaryCurrency(company.base) !== "USD") return fail("Unsupported functional currency");
  const book = await readMixedAccountBalances(tx, { ...request, source: "account-balances", fxClosing: undefined }, companyId, checkpoint);
  const keys = new Set(selections.map((a) => a.accountKind + ":" + a.accountId));
  checkpoint();
  const masters = (await loadMonetaryMasters(tx, companyId)).filter((m) => keys.has(m.kind + ":" + m.id));
  checkpoint();
  const movements = (await loadNativeMovements(tx, companyId, day)).filter((m) => keys.has(m.kind + ":" + m.target_id));
  const valuation = buildMonetaryFxValuationResult(companyId, {}, day, "USD", masters, movements, { rates: new Map(), errors: {} });
  const accounts = new Map(valuation.accounts.map((a) => [a.accountKey, a]));
  const quotes = new Map<string, MonetaryRate>();
  const rows: ReportSourceRow[] = [];
  for (const b of book) {
    checkpoint();
    const account = accounts.get(b.kind + ":" + b.recordId);
    if (!account || account.deleted || account.eligibility === "needs_review" || account.unresolvedEntryCount ||
        account.unresolvedOpening || account.openingBookMismatch || account.historicalBaseUsd === null ||
        b.openingSideAssumed || !new D(account.bookClosingUsd).toDecimalPlaces(2).eq(String(b.closing))) {
      return fail("Monetary closing is ineligible, unresolved or does not reconcile to posted ledger");
    }
    const native = Object.fromEntries(Object.entries(account.nativeBalancesByCurrency).sort(([a], [b]) => a.localeCompare(b)));
    const evidence: MonetaryRate[] = [];
    let closing: string;
    if (config.mode === "native") {
      closing = native[config.currency] ?? "0.000000";
    } else {
      for (const currency of Object.keys(native)) {
        if (currency === "USD") continue;
        if (!quotes.has(currency)) {
          try {
            quotes.set(currency, validateDatedQuote(await datedMonetaryRateTx(tx, companyId, currency, day), currency, day, config.maxRateAgeDays));
          } catch (error) {
            if (error instanceof MonetaryFxError) return fail("Stored FX rate is missing, invalid or conflicting");
            throw error;
          }
        }
        evidence.push(quotes.get(currency)!);
      }
      closing = translateClosing(native, quotes);
    }
    rows.push({ companyId, recordId: b.recordId, kind: b.kind, name: b.name,
      currency: config.mode === "native" ? config.currency : "USD", bookCurrency: "USD",
      valuationMode: config.mode, valuationDate: day, closing, bookClosingUsd: b.closing,
      historicalBaseUsd: account.historicalBaseUsd, nativeBalances: JSON.stringify(native), rateEvidence: JSON.stringify(evidence) });
  }
  await tx.execute(sql`SELECT set_config('app.current_company_id', ${previous}, true)`);
  return rows;
}
