import { z } from "zod";
import type { FactoryRetailPair } from "./retail-sack-custody/factoryRetailSackPair";
import { sackPaymentCents, sackPaymentMoney } from "./retail-sack-custody/factorySackPaymentModel.mjs";

export const positiveId = z.number().int().positive().max(2147483647);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const t = Date.parse(s + "T00:00:00Z");
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
  }, "Enter a valid calendar date");
const money = z
  .string()
  .regex(/^\d{1,13}(?:\.\d{1,2})?$/)
  .transform((s) => sackPaymentMoney(sackPaymentCents(s)))
  .refine((s) => s !== "0.00", "Transfer allocations must be positive");
export const cashAccount = z.strictObject({
  type: z.enum(["bank", "cash"]),
  id: positiveId,
});
export const allocation = z.strictObject({
  receiptId: positiveId,
  amount: money,
});
export const confirmFactorySackPaymentSchema = z.strictObject({
  requestKey: z.string().uuid(),
  paymentDate: date,
  amount: money,
  transferReference: z.string().trim().min(5).max(160),
  confirmationEvidence: z.string().trim().min(8).max(1000),
  factoryCash: cashAccount,
  retailCash: cashAccount,
  allocations: z
    .array(allocation)
    .min(1)
    .max(200)
    .transform((items) => items.sort((a, b) => a.receiptId - b.receiptId)),
  confirmFactoryReceipt: z.literal(true),
  confirmRetailPayment: z.literal(true),
});
export const reverseFactorySackPaymentSchema = z.strictObject({
  requestKey: z.string().uuid(),
  reversalDate: date,
  reason: z.string().trim().min(10).max(1000),
  confirmFactoryReversal: z.literal(true),
  confirmRetailReversal: z.literal(true),
});
export type TripIdentity = FactoryRetailPair & {
  orderId: number;
  dispatchId: number;
  financialId: number;
  revision: number;
  sourceFingerprint: string;
};
export type CashAccount = z.infer<typeof cashAccount>;
export const settlementIdentity = {
  factoryCompanyId: positiveId,
  retailCompanyId: positiveId,
  customerId: positiveId,
  supplierId: positiveId,
  orderId: positiveId,
  dispatchId: positiveId,
  financialId: positiveId,
  revision: positiveId,
  sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
};
const vouchers = { factoryVoucherId: positiveId, retailVoucherId: positiveId };
export const paymentEvidence = z.object({
  ...settlementIdentity,
  ...confirmFactorySackPaymentSchema.shape,
  ...vouchers,
  requestFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  factoryReceivableLedgerId: positiveId.nullable(),
});
export const reversalEvidence = z.object({
  ...settlementIdentity,
  ...reverseFactorySackPaymentSchema.shape,
  ...vouchers,
  paymentId: positiveId,
  requestFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});
export const sackPaymentEnabled = () => process.env.RETAIL_SACK_PAIRED_PAYMENT_ENABLED === "true";
export function assertSameTrip(a: TripIdentity, b: TripIdentity) {
  for (const k of Object.keys(settlementIdentity) as (keyof TripIdentity)[])
    if (a[k] !== b[k]) throw Error("Payment evidence belongs to another posted dispatch");
}

export function paymentLeg(
  m: Omit<z.infer<typeof paymentEvidence>, "factoryVoucherId" | "retailVoucherId">,
  paymentId: number,
  side: "retail" | "factory"
) {
  const f = side === "factory";
  return {
    companyId: f ? m.factoryCompanyId : m.retailCompanyId,
    side,
    partyId: f ? m.customerId : m.supplierId,
    ledgerId: f ? m.factoryReceivableLedgerId : null,
    cash: f ? m.factoryCash : m.retailCash,
    amount: m.amount,
    paymentId,
  };
}
