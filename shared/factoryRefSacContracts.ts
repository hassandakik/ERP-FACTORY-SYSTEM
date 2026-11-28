import { z } from "zod";
import { masterBaleWeight } from "./factoryMasterBaleContracts";

const id = z.number().int().positive().max(2147483647);
const paramId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(id);
export const MAX_REF_SAC_BATCH = 100;
export const REF_SAC_CURRENCY = "USD";
export const refSacPrice = z.string().trim().regex(/^\d{1,18}(?:\.\d{1,2})?$/, "Enter a nonnegative selling price with up to 2 decimals");
export const refSacDraft = z.strictObject({ weightKg: masterBaleWeight, sellingPrice: refSacPrice });
export const refSacGenerateBody = z.strictObject({
  expectedCompanyId: id,
  requestId: z.string().regex(/^[a-f0-9]{32}$/),
  sacks: z.array(refSacDraft).min(1).max(MAX_REF_SAC_BATCH),
});
export const refSacPriceBody = z.strictObject({
  expectedCompanyId: id,
  sellingPrice: refSacPrice,
  expectedSellingPrice: refSacPrice,
});
export const refSacVoidBody = z.strictObject({
  expectedCompanyId: id,
  reason: z.string().trim().min(1).max(500),
});
export const refSacListQuery = z.strictObject({
  expectedCompanyId: paramId,
  page: paramId.pipe(z.number().max(100000)).optional(),
});
export const refSacParams = z.strictObject({ id: paramId, sackId: paramId });
export type RefSacGenerate = z.infer<typeof refSacGenerateBody>;
export type RefSacPrice = z.infer<typeof refSacPriceBody>;
export type RefSacVoid = z.infer<typeof refSacVoidBody>;
export type RefSacDraft = z.infer<typeof refSacDraft>;

// Decimal strings stay exact in both browser previews and server guards.
export function decimalUnits(value: string, scale: number): bigint {
  if (!/^\d+(?:\.\d+)?$/.test(value)) throw new Error("Invalid decimal amount");
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > scale) throw new Error("Too many decimal places");
  return BigInt(whole) * 10n ** BigInt(scale) + BigInt(fraction.padEnd(scale, "0") || "0");
}

export function formatDecimalUnits(units: bigint, scale: number): string {
  const negative = units < 0n;
  const digits = (negative ? -units : units).toString().padStart(scale + 1, "0");
  return (negative ? "-" : "") + (scale ? digits.slice(0, -scale) + "." + digits.slice(-scale) : digits);
}

export function refSacBatchTotals(sacks: readonly RefSacDraft[]) {
  let weight = 0n;
  let price = 0n;
  for (const sack of sacks) {
    weight += decimalUnits(sack.weightKg, 3);
    price += decimalUnits(sack.sellingPrice, 2);
  }
  return { weightKg: formatDecimalUnits(weight, 3), sellingValue: formatDecimalUnits(price, 2) };
}

export type RefSacRow = {
  id: number;
  referenceNumber: string;
  weightKg: string;
  sellingPrice: string;
  currencyCode: string;
  createdAt: string;
  voidedAt: string | null;
  soldSaleId: number | null;
};
export type RefSacPage = {
  master: { id: number; referenceNumber: string; originalWeightKg: string };
  allocatedWeightKg: string;
  remainingWeightKg: string;
  availableCount: number;
  soldCount: number;
  availableValue: { currencyCode: string; sellingValue: string }[];
  rows: RefSacRow[];
  page: number;
  hasMore: boolean;
  canManage: boolean;
};
export type RefSacReceipt = {
  references: string[];
  createdCount: number;
  replayed: boolean;
};
