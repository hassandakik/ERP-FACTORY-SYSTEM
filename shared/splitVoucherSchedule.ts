import Decimal from "decimal.js";
import { z } from "zod";
import { companyRateDateSchema } from "./companyRatePolicy";
import { addDays, monthEnd } from "./factoryIntelligence/calendar";

export const splitVoucherInputSchema = z.strictObject({
  companyId: z.number().int().positive(),
  requestId: z.string().uuid(),
  mode: z.enum(["prepaid", "scheduled"]),
  voucherType: z.enum(["Payment", "Journal"]),
  scheduledPaymentVoucher: z.literal(true).optional(),
  paymentDate: companyRateDateSchema.nullable(),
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
  input: Pick<SplitVoucherInput, "startDate" | "endDate" | "total">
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
  const dates: string[] = [];
  for (let date = startDate; date <= endDate;) {
    const end = monthEnd(date);
    dates.push(end < endDate ? end : endDate);
    if (dates.length > 120) throw new Error("A split voucher can cover at most 120 months");
    if (end >= endDate) break;
    date = addDays(end, 1);
  }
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
