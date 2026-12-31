import { companyHasRule } from "../company-rules/companyRuleRegistry";
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import type { AccrualPassPosting } from "./shared/accrual-posting";
import { recordedRentalPaymentRate } from "./rentalPaymentRate";
import { isKitweCalendarMonthContract } from "./rentalPeriodService";

type AccrualFxOptions = { verifiedCalendarForeign?: boolean };

/** The reviewed Kitwe House (ZMW) / Shop (USD) calendar-month accruals. */
function isLegacyKitweAccrual(input: AccrualPassPosting): boolean {
  return (
    companyHasRule(input.companyId, "kitwe_calendar_rent") &&
    input.module === "ERP" &&
    isKitweCalendarMonthContract(input.kitweContractId) &&
    input.currency === (input.kitweContractId === 52 ? "ZMW" : "USD")
  );
}

/** Only legacy Kitwe or verified foreign calendar-month ERP accruals; never deferred recognition. */
function assertAccrualFxScope(input: AccrualPassPosting, options: AccrualFxOptions | undefined): void {
  const legacyKitwe = isLegacyKitweAccrual(input);
  const calendarForeign =
    options?.verifiedCalendarForeign === true && input.module === "ERP" && input.currency !== "USD";
  if ((!legacyKitwe && !calendarForeign) || input.pass === "deferred-recognition") {
    throw new Error("KITWE_RENT_FX_SCOPE_INVALID");
  }
}

/** Attach audited native/base pricing to verified foreign-currency calendar-rent accruals. */
export async function attachKitweAccrualFx(tx: DbTransaction, input: AccrualPassPosting, options?: AccrualFxOptions) {
  assertAccrualFxScope(input, options);
  if (input.currency === "USD") return { lines: input.lines };
  const rate =
    input.pass === "accrual"
      ? await recordedRentalPaymentRate(input.companyId, input.currency, input.voucherDate, tx)
      : await bookedKitweRate(tx, input.companyId, input.currency, input.ledgerRowIds, input.voucherDate);
  const lines = input.lines
    .filter((line) => !toMoney(line.debit ?? 0).isZero() || !toMoney(line.credit ?? 0).isZero())
    .map((line) => ({
      ...line,
      transaction: { currency: "ZMW", amount: toMoney(line.debit ?? 0).plus(toMoney(line.credit ?? 0)), rate },
    }));
  return { exchangeRate: rate, lines };
}

async function bookedKitweRate(
  tx: DbTransaction,
  companyId: number,
  currency: string,
  ids: number[],
  asOfDate: string
): Promise<string> {
  const found = await tx.execute(sql`
    SELECT DISTINCT p.exchange_rate::text AS rate
    FROM property_payments p JOIN vouchers v ON v.id=p.voucher_id AND v.company_id=p.company_id
    WHERE p.company_id=${companyId} AND p.currency=${currency}
      AND p.posting_status='POSTED' AND p.payment_date<=${asOfDate}::date
      AND v.deleted_at IS NULL AND v.optional=FALSE AND v.currency=${currency}
      AND p.ledger_row_id IN (${sql.join(
        ids.map((id) => sql`${id}`),
        sql`,`
      )})
  `);
  const rate = found.rows[0]?.rate;
  if (found.rows.length !== 1 || typeof rate !== "string" || !toMoney(rate).gt(0)) {
    throw new Error("KITWE_RENT_PREPAY_BOOKED_RATE_NOT_UNIQUE");
  }
  return rate;
}
