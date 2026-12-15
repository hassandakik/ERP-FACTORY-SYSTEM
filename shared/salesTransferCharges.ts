import Decimal from "decimal.js";
import { z } from "zod";

export const kinds = ["Freight", "Surcharge", "Fumigation", "Document Charges"] as const;
export const chargeInput = z
  .array(
    z.strictObject({
      id: z.uuid(),
      accountId: z.number().int().positive().max(2147483647),
      type: z.enum(kinds),
      note: z.string().trim().max(140),
      amount: z
        .string()
        .regex(/^\d{1,18}(?:\.\d{1,2})?$/)
        .refine((v) => Number(v) > 0),
    }),
  )
  .refine((rows) => new Set(rows.map((r) => r.id.toLowerCase())).size === rows.length);
export type InputCharge = z.infer<typeof chargeInput>[number];
export type Charge = {
  charge_id: string;
  account_id: number;
  stage: "source" | "properties" | "destination";
  amount: string;
  narration: string;
};
const Money = Decimal.clone({ precision: 42 });
export function cost(goods: string, rows: readonly { amount: string }[]) {
  return rows.reduce((v, c) => v.plus(c.amount), new Money(goods)).toFixed(2);
}
export function chargeTotals(charges: Charge[]) {
  return kinds.map((type) =>
    cost(
      "0",
      charges.filter((c) => c.narration.split(" · ")[0] === type),
    ),
  );
}
export function preview(base: string, charges: InputCharge[]) {
  const parsed = chargeInput.safeParse(charges);
  if (!parsed.success) return null;
  const total = cost(base, parsed.data);
  return total.length <= 21 ? total : null;
}
