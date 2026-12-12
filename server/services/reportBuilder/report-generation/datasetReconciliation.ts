import Decimal from "decimal.js";
import type { ReportSourceId, ReportSourceResult, ReportSourceRow } from "@shared/reportBuilder/dataSources";
import {
  ReconciliationDecimal as D,
  failReconciliation as fail,
  numericEvidence as number,
  postedBalance,
} from "./reconciliationEvidence";

interface FxQuoteEvidence {
  currency: string;
  baseCurrency: string;
  effectiveDate: string;
  source: string;
  rateId: number;
  rateUnitPerBase: string;
  rateBasePerUnit: string;
}

export function reconcileAccountBalanceRows(data: ReportSourceResult) {
  for (const row of data.rows) postedBalance(row);
}

/** Native balances are a bounded object of ISO-coded plain decimals; quotes a bounded array. */
function verifyFxEvidenceShape(native: Record<string, unknown>, quotes: FxQuoteEvidence[]) {
  if (
    !native ||
    typeof native !== "object" ||
    Array.isArray(native) ||
    !Array.isArray(quotes) ||
    Object.keys(native).length > 100 ||
    quotes.length > 100
  )
    fail();
  for (const [currency, value] of Object.entries(native)) {
    if (!/^[A-Z]{3}$/.test(currency)) fail();
    number(value);
  }
}

function parseFxEvidence(row: ReportSourceRow, asOf: string | null) {
  const nativeText = row.nativeBalances,
    evidenceText = row.rateEvidence;
  if (
    typeof nativeText !== "string" ||
    typeof evidenceText !== "string" ||
    row.valuationDate !== asOf ||
    row.bookCurrency !== "USD"
  )
    fail();
  const native = JSON.parse(nativeText) as Record<string, unknown>;
  const quotes = JSON.parse(evidenceText) as FxQuoteEvidence[];
  verifyFxEvidenceShape(native, quotes);
  return { native, quotes };
}

function verifyNativeValuation(row: ReportSourceRow, native: Record<string, unknown>, quotes: FxQuoteEvidence[]) {
  const currency = row.currency;
  if (typeof currency !== "string" || quotes.length || !number(native[currency] ?? "0").eq(number(row.closing))) fail();
}

function verifyQuoteDate(quote: FxQuoteEvidence | undefined, asOf: string | null): asserts quote is FxQuoteEvidence {
  if (
    !quote ||
    quote.baseCurrency !== "USD" ||
    typeof quote.effectiveDate !== "string" ||
    !asOf ||
    quote.effectiveDate > asOf ||
    !Number.isSafeInteger(quote.rateId) ||
    quote.rateId <= 0
  )
    fail();
}

/** Translate one native amount to USD in the recorded quote direction. */
function translateWithRecordedRate(amount: Decimal, quote: FxQuoteEvidence): Decimal {
  if (quote.source === "DIRECT_RECORDED") {
    const rate = number(quote.rateUnitPerBase);
    if (rate.lte(0)) fail();
    return amount.div(rate);
  }
  if (quote.source === "INVERSE_RECORDED") {
    const rate = number(quote.rateBasePerUnit);
    if (rate.lte(0)) fail();
    return amount.times(rate);
  }
  return fail();
}

function verifyTranslatedValuation(
  row: ReportSourceRow,
  native: Record<string, unknown>,
  quotes: FxQuoteEvidence[],
  asOf: string | null
) {
  if (row.valuationMode !== "translated-usd" || row.currency !== "USD") fail();
  const byCurrency = new Map(quotes.map((quote) => [quote.currency, quote]));
  if (byCurrency.size !== quotes.length || quotes.length !== Object.keys(native).filter((c) => c !== "USD").length)
    fail();
  let sum = new D(0);
  for (const [currency, value] of Object.entries(native)) {
    const amount = number(value);
    if (currency === "USD") {
      sum = sum.plus(amount);
      continue;
    }
    const quote = byCurrency.get(currency);
    verifyQuoteDate(quote, asOf);
    sum = sum.plus(translateWithRecordedRate(amount, quote));
  }
  if (!sum.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).eq(number(row.closing))) fail();
}

export function reconcileFxClosingRows(data: ReportSourceResult) {
  for (const row of data.rows) {
    const { native, quotes } = parseFxEvidence(row, data.asOf);
    if (row.valuationMode === "native") verifyNativeValuation(row, native, quotes);
    else verifyTranslatedValuation(row, native, quotes, data.asOf);
    number(row.bookClosingUsd);
    number(row.historicalBaseUsd);
  }
}

function verifyStatementRowIdentity(row: ReportSourceRow, first: ReportSourceRow, index: number) {
  if (
    row.currency !== "USD" ||
    row.accountId !== first.accountId ||
    row.accountKind !== first.accountKind ||
    row.companyId !== first.companyId ||
    row.recordId !== index + 1
  )
    fail();
}

function statementMovement(row: ReportSourceRow) {
  const debit = number(row.debit),
    credit = number(row.credit);
  if (debit.lt(0) || credit.lt(0) || (debit.gt(0) && credit.gt(0))) fail();
  return { debit, credit };
}

function outsideStatementPeriod(bookedDate: string, data: ReportSourceResult) {
  return (!!data.from && bookedDate < data.from) || (!!data.asOf && bookedDate > data.asOf);
}

/** Posted line checks; returns the booked date that later lines must not precede. */
function verifyPostedStatementRow(row: ReportSourceRow, ids: Set<unknown>, previous: string, data: ReportSourceResult) {
  if (
    row.rowKind !== "posted" ||
    !Number.isSafeInteger(row.entryId) ||
    Number(row.entryId) <= 0 ||
    ids.has(row.entryId)
  )
    fail();
  const bookedDate = row.bookedDate;
  if (typeof bookedDate !== "string" || bookedDate < previous || outsideStatementPeriod(bookedDate, data)) fail();
  ids.add(row.entryId);
  return bookedDate;
}

/** Opening and closing lines carry no movement and no journal entry. */
function verifyStatementBoundaryRow(row: ReportSourceRow, debit: Decimal, credit: Decimal) {
  if (!debit.isZero() || !credit.isZero() || row.entryId !== null) fail();
}

export function reconcileStatementRows(data: ReportSourceResult) {
  const rows = data.rows,
    first = rows[0],
    last = rows.at(-1);
  if (rows.length < 2 || first.rowKind !== "opening" || last?.rowKind !== "closing") fail();
  let running = number(first.runningBalance);
  const ids = new Set<unknown>();
  let previous = "";
  for (const [i, row] of rows.entries()) {
    verifyStatementRowIdentity(row, first, i);
    const { debit, credit } = statementMovement(row);
    if (i === 0 || i === rows.length - 1) verifyStatementBoundaryRow(row, debit, credit);
    else {
      previous = verifyPostedStatementRow(row, ids, previous, data);
      running = running.plus(debit).minus(credit);
    }
    if (!running.eq(number(row.runningBalance))) fail();
  }
}

const DATASET_RECONCILERS = new Map<ReportSourceId, (data: ReportSourceResult) => void>([
  ["account-balances", reconcileAccountBalanceRows],
  ["account-fx-closing", reconcileFxClosingRows],
  ["account-statement", reconcileStatementRows],
]);

/** Re-derive captured ledger evidence for the sources that carry arithmetic identities. */
export function reconcileDataset(data: ReportSourceResult) {
  DATASET_RECONCILERS.get(data.source)?.(data);
}
