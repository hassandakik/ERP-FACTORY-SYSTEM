import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { loadMonetaryMasters, loadNativeMovements } from "../../accounting/monetary-fx/monetaryFxValuationService";
import { buildMonetaryFxValuationResult } from "../../accounting/monetary-fx/monetaryFxValuationServiceResult";
import { canonicalMonetaryCurrency } from "../../accounting/monetary-fx/monetaryFxValuationCore";
import { datedMonetaryRateTx, MonetaryFxError, type MonetaryRate } from "../../accounting/monetary-fx/monetaryFxRates";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { readMixedAccountBalances } from "./accountBalanceSource";
import { validateDatedQuote, translateClosing } from "./fxClosingMath";
import {
  ReportSourceError,
  type ReportSourceDescriptor,
  type ReportSourceRequest,
  type ReportSourceRow,
} from "@shared/reportBuilder/dataSources";

export const FX_CLOSING_DESCRIPTOR: ReportSourceDescriptor = {
  id: "account-fx-closing",
  label: "Monetary closing balances (native or dated USD)",
  basis: "monetary-closing",
  notes:
    "Closing only. Eligible cash/bank/customer/loan accounts under existing monetary valuation policy. Original and posted USD are distinct bases; no journal writes.",
  columns: [
    { key: "companyId", type: "integer", nullable: false },
    { key: "recordId", type: "integer", nullable: false },
    { key: "kind", type: "text", nullable: false },
    { key: "name", type: "text", nullable: false },
    { key: "currency", type: "text", nullable: false },
    { key: "bookCurrency", type: "text", nullable: false },
    { key: "valuationMode", type: "text", nullable: false },
    { key: "valuationDate", type: "date", nullable: false },
    { key: "closing", type: "decimal", nullable: false },
    { key: "bookClosingUsd", type: "decimal", nullable: false },
    { key: "historicalBaseUsd", type: "decimal", nullable: false },
    { key: "nativeBalances", type: "text", nullable: false },
    { key: "rateEvidence", type: "text", nullable: false },
  ],
};
const fail = (message: string): never => {
  throw new ReportSourceError("SOURCE_CONTRACT", message);
};
const D = Decimal.clone({ precision: 100, rounding: Decimal.ROUND_HALF_UP });
type FxClosingConfig = NonNullable<ReportSourceRequest["fxClosing"]>;
type BookRow = Awaited<ReturnType<typeof readMixedAccountBalances>>[number];
type ValuationAccount = ReturnType<typeof buildMonetaryFxValuationResult>["accounts"][number];
interface FxCapture {
  readonly tx: DbTransaction;
  readonly companyId: number;
  readonly day: string;
  readonly config: FxClosingConfig;
  readonly quotes: Map<string, MonetaryRate>;
}

/** The monetary valuation must be clean and its book closing must equal the posted ledger to the cent. */
function verifyEligibleAccount(account: ValuationAccount | undefined, b: BookRow): asserts account is ValuationAccount {
  if (
    !account ||
    account.deleted ||
    account.eligibility === "needs_review" ||
    account.unresolvedEntryCount ||
    account.unresolvedOpening ||
    account.openingBookMismatch ||
    account.historicalBaseUsd === null ||
    b.openingSideAssumed ||
    !new D(account.bookClosingUsd).toDecimalPlaces(2).eq(String(b.closing))
  ) {
    fail("Monetary closing is ineligible, unresolved or does not reconcile to posted ledger");
  }
}

function sortedNativeBalances(account: ValuationAccount): Record<string, string> {
  const native = Object.fromEntries(
    Object.entries(account.nativeBalancesByCurrency).sort(([a], [b]) => a.localeCompare(b))
  );
  for (const [currency, amount] of Object.entries(native)) {
    if (canonicalMonetaryCurrency(currency) !== currency || !/^-?\d+(\.\d+)?$/.test(amount) || amount.length > 60)
      fail("Invalid native monetary evidence");
  }
  return native;
}

/** One dated stored quote per currency per capture; rate-store failures become source contract errors. */
async function datedQuote(capture: FxCapture, currency: string, maxAge: number): Promise<MonetaryRate> {
  const cached = capture.quotes.get(currency);
  if (cached) return cached;
  let quote: MonetaryRate;
  try {
    quote = validateDatedQuote(
      await datedMonetaryRateTx(capture.tx, capture.companyId, currency, capture.day),
      currency,
      capture.day,
      maxAge
    );
  } catch (error) {
    if (error instanceof MonetaryFxError) return fail("Stored FX rate is missing, invalid or conflicting");
    throw error;
  }
  capture.quotes.set(currency, quote);
  return quote;
}

async function valuedClosing(capture: FxCapture, native: Record<string, string>) {
  const evidence: MonetaryRate[] = [];
  const config = capture.config;
  if (config.mode === "native") return { closing: native[config.currency] ?? "0.000000", evidence };
  for (const currency of Object.keys(native)) {
    if (currency === "USD") continue;
    evidence.push(await datedQuote(capture, currency, config.maxRateAgeDays));
  }
  return { closing: translateClosing(native, capture.quotes), evidence };
}

async function fxClosingRow(capture: FxCapture, b: BookRow, account: ValuationAccount): Promise<ReportSourceRow> {
  const native = sortedNativeBalances(account);
  const { closing, evidence } = await valuedClosing(capture, native);
  const config = capture.config;
  return {
    companyId: capture.companyId,
    recordId: b.recordId,
    kind: b.kind,
    name: b.name,
    currency: config.mode === "native" ? config.currency : "USD",
    bookCurrency: "USD",
    valuationMode: config.mode,
    valuationDate: capture.day,
    closing,
    bookClosingUsd: b.closing,
    historicalBaseUsd: account.historicalBaseUsd,
    nativeBalances: JSON.stringify(native),
    rateEvidence: JSON.stringify(evidence),
  };
}

/** Runs inside the existing report MVCC transaction. Scope-changing legacy rate
 * helper is bracketed with restoration; exceptions abort the entire capture.
 */
export async function readFxClosing(
  tx: DbTransaction,
  request: ReportSourceRequest,
  companyId: number,
  checkpoint: () => void
): Promise<ReportSourceRow[]> {
  const config = request.fxClosing;
  const day = request.asOf;
  const selections = request.accountSelections?.filter((a) => a.companyId === companyId);
  if (!config || !day || !selections?.length) return fail("Missing explicit FX selection");
  const before = await tx.execute<{ scope: string }>(
    sql`SELECT current_setting('app.current_company_id', true) AS scope`
  );
  const previous = before.rows[0]?.scope;
  if (!previous || !/^\d+$/.test(previous)) return fail("Missing report tenant scope");
  await assertTransactionCompanyScope(tx, companyId);
  const [company] = (
    await tx.execute<{ base: string | null }>(sql`SELECT base_currency AS base FROM companies WHERE id = ${companyId}`)
  ).rows;
  if (!company || canonicalMonetaryCurrency(company.base) !== "USD") return fail("Unsupported functional currency");
  const book = await readMixedAccountBalances(
    tx,
    { ...request, source: "account-balances", fxClosing: undefined },
    companyId,
    checkpoint
  );
  const keys = new Set(selections.map((a) => a.accountKind + ":" + a.accountId));
  checkpoint();
  const masters = (await loadMonetaryMasters(tx, companyId)).filter((m) => keys.has(m.kind + ":" + m.id));
  checkpoint();
  const movements = (await loadNativeMovements(tx, companyId, day)).filter((m) => keys.has(m.kind + ":" + m.target_id));
  const valuation = buildMonetaryFxValuationResult({
    companyId,
    policy: {},
    businessDate: day,
    baseCurrency: "USD",
    masters,
    movements,
    rateResolution: {
      rates: new Map(),
      errors: {},
    },
  });
  const accounts = new Map(valuation.accounts.map((a) => [a.accountKey, a]));
  const capture: FxCapture = { tx, companyId, day, config, quotes: new Map() };
  const rows: ReportSourceRow[] = [];
  for (const b of book) {
    checkpoint();
    const account = accounts.get(b.kind + ":" + b.recordId);
    verifyEligibleAccount(account, b);
    rows.push(await fxClosingRow(capture, b, account));
  }
  await tx.execute(sql`SELECT set_config('app.current_company_id', ${previous}, true)`);
  return rows;
}
