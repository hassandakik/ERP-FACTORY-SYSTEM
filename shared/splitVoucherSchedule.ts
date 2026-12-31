import { anniversaryDates, coverageDates, monthlyAnniversary } from "./splitCoverage";
import Decimal from "decimal.js";
import { z } from "zod";
import { companyRateDateSchema } from "./companyRatePolicy";

export const splitVoucherInputSchema = z.strictObject({
  companyId: z.number().int().positive(),
  requestId: z.string().uuid(),
  mode: z.enum(["prepaid", "scheduled"]),
  voucherType: z.enum(["Payment", "Journal"]),
  scheduledPaymentVoucher: z.literal(true).optional(),
  paymentDate: companyRateDateSchema.nullable(),
  coverageMonths: z.number().int().min(1).max(120).optional(),
  startDate: companyRateDateSchema,
  endDate: companyRateDateSchema,
  total: z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/),
  expenseAccountId: z.number().int().positive(),
  prepaidAccountId: z.number().int().positive().nullable(),
  cashAccountType: z.enum(["bank", "ledger"]),
  cashAccountId: z.number().int().positive(),
  description: z.string().trim().min(1).max(500),
});

export type SplitVoucherInput = z.infer<typeof splitVoucherInputSchema>;

export type SplitVoucherPeriod = { date: string; amount: string; voucherId?: number; voucherNumber?: string };

export function buildSplitVoucherSchedule(
  input: Pick<SplitVoucherInput, "startDate" | "endDate" | "total" | "coverageMonths">
): SplitVoucherPeriod[] {
  const { startDate, endDate, total } = input;
  if (
    !companyRateDateSchema.safeParse(startDate).success ||
    !companyRateDateSchema.safeParse(endDate).success ||
    startDate > endDate
  ) {
    throw new Error("Invalid split voucher date range");
  }
  if (!splitVoucherInputSchema.shape.total.safeParse(total).success) throw new Error("Invalid amount");
  // Accept inclusive-end presets prepared by older clients without changing saved periods.
  const dates =
    input.coverageMonths === undefined
      ? anniversaryDates(startDate, endDate)
      : monthlyAnniversary(startDate, input.coverageMonths) === endDate
        ? anniversaryDates(startDate, endDate)
        : coverageDates(startDate, endDate, input.coverageMonths);
  const cents = new Decimal(total).times(100);
  if (cents.lt(dates.length)) throw new Error("Each journal must have a positive amount");
  const regular = cents.div(dates.length).floor();
  const remainder = cents.minus(regular.times(dates.length));
  return dates.map((date, index) => ({
    date,
    amount: regular
      .plus(index === dates.length - 1 ? remainder : 0)
      .div(100)
      .toFixed(2),
  }));
}
