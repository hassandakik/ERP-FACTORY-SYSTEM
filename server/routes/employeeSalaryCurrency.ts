import { companyBusinessDate } from "../services/accounting/companyBusinessDate";
import { assertApprovedZmwVoucherRate, ZambiaVoucherRateError } from "../services/accounting/zambiaVoucherRatePolicy";
import Decimal from "decimal.js";

export function salaryZmwToUsd(amount: unknown, rate: string): string {
  const text = String(amount ?? "");
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(text))
    throw new ZambiaVoucherRateError("Enter a non-negative Kwacha salary with up to two decimal places.");
  const fx = new Decimal(rate);
  if (!fx.isFinite() || fx.lte(0)) throw new ZambiaVoucherRateError("Approved USD/ZMW salary rate required.");
  return new Decimal(text).div(fx).toFixed(2);
}

/** Salary master data remains USD. Only explicit native salary input is converted. */
export async function resolveEmployeeSalaryInput(companyId: number | undefined, body: {
  monthlySalary?: unknown; salaryCurrency?: "USD" | "ZMW"; salaryExchangeRate?: string;
}) {
  if (body.salaryCurrency !== "ZMW") return body.monthlySalary;
  if (!companyId) throw new ZambiaVoucherRateError("Select a company before entering Kwacha salary.");
  const date = await companyBusinessDate(companyId);
  const rate = await assertApprovedZmwVoucherRate(companyId, date, "ZMW", body.salaryExchangeRate);
  if (!rate) throw new ZambiaVoucherRateError("Approved USD/ZMW salary rate required.");
  return salaryZmwToUsd(body.monthlySalary, rate);
}
