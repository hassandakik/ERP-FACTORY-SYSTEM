import { z } from "zod";
import { decimalUnits, formatDecimalUnits, refSacPrice } from "./factoryRefSacContracts";
import { refSacReference } from "./factoryRefSacLabels";

export const MAX_REF_SACS_PER_SALE = 100;
export const REF_SAC_POS_MAX_PRICE = "999999999.99";
const id = z.number().int().positive().max(2147483647);
const queryId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(id);
export const refSacPosLookupQuery = z.strictObject({
  expectedCompanyId: queryId,
  locationId: queryId,
  reference: refSacReference,
});

export const refSacPosLookupResponse = z.strictObject({
  companyId: id,
  locationId: id,
  referenceNumber: refSacReference,
  productId: id,
  productName: z.string(),
  articleCode: z.string(),
  weightKg: z.string(),
  sellingPrice: refSacPrice,
  currencyCode: z.literal("USD"),
});
export type RefSacPosLookup = z.infer<typeof refSacPosLookupResponse>;

// Match the existing Factory POS scanner's case/separator normalization.
export const normalizeRefSacScan = (value: string) => value.toUpperCase().replace(/[\s.\-_]/g, "");
export const isRefSacScan = (value: string) => /^REFSAC[0-9]+$/.test(normalizeRefSacScan(value));
export function canonicalRefSacScan(value: string): string | null {
  const match = /^REFSAC([1-9][0-9]{0,9})$/.exec(normalizeRefSacScan(value));
  return match ? "REFSAC-" + match[1] : null;
}

export function exactRefSacPosPrice(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const parsed = refSacPrice.safeParse(String(value));
  if (!parsed.success) return null;
  const cents = decimalUnits(parsed.data, 2);
  if (cents > decimalUnits(REF_SAC_POS_MAX_PRICE, 2)) return null;
  return formatDecimalUnits(cents, 2);
}

export function validateRefSacPosLines(
  items: readonly { refSacReference?: unknown; quantity?: unknown; unitPrice?: unknown }[],
  currency: unknown
): string[] {
  const refs = items.filter((item) => item.refSacReference !== undefined);
  if (!refs.length) return [];
  if (String(currency || "USD") !== "USD") throw new Error("REF SACs must be sold in USD.");
  if (refs.length > MAX_REF_SACS_PER_SALE) throw new Error("Too many REF SACs in one sale.");
  const result = refs.map((item) => {
    const reference = refSacReference.parse(item.refSacReference);
    if (String(item.quantity) !== "1") throw new Error("Each REF SAC is exactly one physical sack.");
    if (exactRefSacPosPrice(item.unitPrice) === null) throw new Error("Invalid REF SAC selling price.");
    return reference;
  });
  if (new Set(result).size !== result.length) throw new Error("A REF SAC cannot appear twice in one sale.");
  return result;
}
