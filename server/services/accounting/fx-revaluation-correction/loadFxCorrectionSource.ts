// Extracted from ./fxRevaluationCorrection.ts
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { companyBusinessDate } from "../companyBusinessDate";
import { FX_REVALUATION_RATE_CONVENTION, FX_REVALUATION_SOURCE_TYPE } from "../fxRevaluationPosting";
import { getMonetaryFxValuation } from "../monetary-fx/monetaryFxValuationService";
import { companyClosedThroughTx } from "../voucherCorrection";

type Source = {
  id: number;
  voucher_number: string;
  voucher_date: string;
  effective_date: string | null;
  total_amount: string;
  optional: boolean;
  deleted: boolean;
  reversed: boolean;
  later_fx: boolean;
};

type OriginalEntry = {
  id: number;
  ledger_account_id: number | null;
  bank_account_id: number | null;
  customer_id: number | null;
  base_debit_amount: string | null;
  base_credit_amount: string | null;
  narration: string | null;
  rate_convention: string | null;
  transaction_currency: string | null;
  transaction_debit_amount: string | null;
  transaction_credit_amount: string | null;
  historical_exchange_rate: string | null;
};

export class FxCorrectionError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "FxCorrectionError";
  }
}

function validDate(value: string): string {
  const day = String(value).slice(0, 10);
  const ms = Date.parse(day);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== day) {
    throw new FxCorrectionError(400, "FX_CORRECTION_DATE_INVALID", "Choose a valid accounting date.");
  }
  return day;
}

export function foreignPerUsd(rate: { rate: string; direction: "FOREIGN_PER_USD" | "USD_PER_FOREIGN" }) {
  const n = new Decimal(rate.rate);
  return (rate.direction === "FOREIGN_PER_USD" ? n : new Decimal(1).div(n)).toDecimalPlaces(10).toFixed(10);
}

async function readSource(companyId: number, voucherId: number) {
  const source = resultRows<Source>(
    await db.execute(sql`
    SELECT v.id, v.voucher_number, v.voucher_date::text, v.effective_date::text,
      v.total_amount::text, v.optional, (v.deleted_at IS NOT NULL) AS deleted,
      EXISTS (SELECT 1 FROM vouchers r WHERE r.company_id=v.company_id
        AND r.reversal_of_voucher_id=v.id AND r.deleted_at IS NULL) AS reversed,
      EXISTS (SELECT 1 FROM accounting_posting_requests p2
        JOIN vouchers v2 ON v2.id=p2.voucher_id
        WHERE p2.company_id=v.company_id AND p2.source_type=${FX_REVALUATION_SOURCE_TYPE}
          AND v2.deleted_at IS NULL AND v2.optional=false AND v2.id<>v.id
          AND NOT EXISTS (SELECT 1 FROM vouchers r2 WHERE r2.company_id=v2.company_id
            AND r2.reversal_of_voucher_id=v2.id AND r2.deleted_at IS NULL)
          AND (v2.voucher_date>v.voucher_date
            OR (v2.voucher_date=v.voucher_date AND v2.id>v.id))) AS later_fx
    FROM vouchers v JOIN accounting_posting_requests p ON p.voucher_id=v.id
      AND p.company_id=v.company_id AND p.source_type=${FX_REVALUATION_SOURCE_TYPE}
    WHERE v.company_id=${companyId} AND v.id=${voucherId} LIMIT 1
  `)
  )[0];
  if (!source)
    throw new FxCorrectionError(
      404,
      "FX_CORRECTION_NOT_AUTOMATIC",
      "This voucher is not an automatic FX revaluation in the selected company."
    );
  const originalEntries = resultRows<OriginalEntry>(
    await db.execute(sql`
    SELECT id, ledger_account_id, bank_account_id, customer_id, narration,
      base_debit_amount::text, base_credit_amount::text, rate_convention,
      transaction_currency, transaction_debit_amount::text,
      transaction_credit_amount::text, historical_exchange_rate::text
    FROM voucher_entries WHERE voucher_id=${voucherId} AND company_id=${companyId} ORDER BY id
  `)
  );
  return { source, originalEntries };
}

export async function loadFxCorrectionSource(companyId: number, voucherId: number, date: string) {
  const hasInvalidIds = () =>
    !Number.isSafeInteger(companyId) || companyId <= 0 || !Number.isSafeInteger(voucherId) || voucherId <= 0;
  if (hasInvalidIds()) {
    throw new FxCorrectionError(400, "FX_CORRECTION_SCOPE_INVALID", "Invalid company or voucher.");
  }
  const targetDate = validDate(date);
  const { source, originalEntries } = await readSource(companyId, voucherId);
  const originalDate = validDate(source.effective_date || source.voucher_date);
  const reversalDate = validDate(source.voucher_date);
  const today = await companyBusinessDate(companyId);
  const closedThrough = await db.transaction((tx) => companyClosedThroughTx(tx, companyId));
  const blockers: string[] = [];
  if (source.deleted || source.optional || source.reversed)
    blockers.push("Source voucher is deleted, optional or already reversed.");
  if (source.later_fx) blockers.push("Later FX revaluations depend on this journal. Review those first.");
  if (originalDate !== reversalDate)
    blockers.push("Original voucher has a different effective date; an accountant must review it.");
  if (targetDate > originalDate) blockers.push("Choose an accounting date on or before the original journal.");
  if (targetDate > today) blockers.push("Future dates cannot be used.");
  if (closedThrough && (targetDate <= closedThrough || reversalDate <= closedThrough)) {
    blockers.push("Original or replacement date is in a closed accounting period.");
  }
  const sourceFx = originalEntries.filter((e) => e.rate_convention === FX_REVALUATION_RATE_CONVENTION);
  const sameDate = targetDate === originalDate;
  // Same-day amount editing is requested for Zambia's ZMW revaluations.
  if (sameDate && !sourceFx.some((entry) => entry.transaction_currency === "ZMW")) {
    blockers.push("Choose an accounting date before the original journal.");
  }
  if (
    originalEntries.length < 2 ||
    !sourceFx.length ||
    originalEntries.some((e) => ![FX_REVALUATION_RATE_CONVENTION, "IDENTITY"].includes(e.rate_convention ?? ""))
  ) {
    blockers.push("Source lines are not a valid protected FX journal.");
  }
  for (const entry of sourceFx) {
    if (hasMissingTransactionAmounts(entry)) {
      blockers.push("An original FX line has unverified native-currency amounts.");
    }
  }
  // Backdated corrections use the historical valuation; same-day edits instead
  // reuse the actual original posted account adjustments (the ledger includes them).
  const valuation = await getMonetaryFxValuation(companyId, {}, targetDate);
  const buildRates = () => {
    if (valuation.baseCurrency !== "USD") blockers.push("Only USD-base companies are supported.");
    const rates = new Map(valuation.rates.map((r) => [r.currency, r]));
    for (const entry of sourceFx) {
      const c = entry.transaction_currency ?? "";
      const rate = rates.get(c);
      if (sameDate) {
        if (!entry.historical_exchange_rate || !new Decimal(entry.historical_exchange_rate).gt(0)) {
          blockers.push("An original FX line has an invalid recorded rate.");
        }
        continue;
      }
      if (
        !rate ||
        !entry.historical_exchange_rate ||
        new Decimal(foreignPerUsd(rate)).minus(entry.historical_exchange_rate).abs().gt("0.000001")
      ) {
        blockers.push(
          "The original " +
            c +
            " rate is not recorded for " +
            targetDate +
            ". Verify its effective date in Settings before correcting."
        );
      }
    }
    return rates;
  };
  const rates = buildRates();
  return { targetDate, source, originalEntries, originalDate, reversalDate, today, blockers, valuation, rates };
}

function hasMissingTransactionAmounts(entry: OriginalEntry) {
  return (
    !entry.transaction_debit_amount ||
    !entry.transaction_credit_amount ||
    new Decimal(entry.transaction_debit_amount).abs().gt(0) ||
    new Decimal(entry.transaction_credit_amount).abs().gt(0)
  );
}
