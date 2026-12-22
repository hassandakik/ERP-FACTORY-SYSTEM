import { z } from "zod";
// Only values the server replay envelope can preserve. Fail before saving if a
// form asks for a different workflow, such as an edit, wallet or paired entry.
export const id = z
  .union([z.number().int().positive(), z.string().regex(/^[1-9]\d{0,9}$/)])
  .refine((value) => Number(value) <= 2_147_483_647);
export const decimal = (digits: number, places = 6, positive = false) => {
  const pattern = new RegExp("^(?:0|[1-9]\\d{0," + (digits - 1) + "})(?:\\.\\d{1," + places + "})?$");
  return z
    .union([z.number().finite(), z.string()])
    .refine((v) => pattern.test(String(v)) && (!positive || Number(v) > 0));
};
export const positiveQty = decimal(12, 6, true);
export const lineQty = decimal(12, 3, true);
export const amount = decimal(15, 6, true);
const rate = decimal(12, 12, true);
export const optionalAmount = z.union([decimal(15), z.literal("")]).nullish();
export const day = z.iso.date();
export const account = z.enum(["ledger", "bank", "supplier", "customer", "factorySupplier", "employee", "fixedAsset"]);
export const notes = z.string().max(2000).nullish();
export const blankOnly = z.literal("").nullish();
const currency = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .optional();
export const moneyFields = { currency, exchangeRate: rate.nullish() };

export function validExchange(value: { currency?: string; exchangeRate?: string | number | null }) {
  return (value.currency ?? "USD") === "USD" ? value.exchangeRate == null : value.exchangeRate != null;
}
