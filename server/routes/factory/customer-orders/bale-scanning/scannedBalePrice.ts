import { positiveFactoryPrice } from "@shared/factoryPriceFallback";
import { toMoney, type MoneyInput } from "../../../../lib/money";

export interface ScannedBaleProformaPrice {
  pricingMode?: string | null;
  pricePerKg?: string | null;
  pricePerBale?: string | null;
}

/** Loading-specific agreement, then proforma, then the catalogue selling price. */
export function resolveScannedBalePrice(input: {
  weightKg: MoneyInput;
  containerPrice?: unknown;
  proformaPrice?: ScannedBaleProformaPrice | null;
  sellingPrice?: unknown;
}): string {
  const containerPrice = positiveFactoryPrice(input.containerPrice);
  if (containerPrice) return toMoney(containerPrice).toFixed(2);

  const line = input.proformaPrice;
  const perKg = positiveFactoryPrice(line?.pricePerKg);
  if (line?.pricingMode === "per_kg" && perKg) {
    // Keep the agreed kilogram rate and round the extended bale amount once.
    return toMoney(input.weightKg).times(toMoney(perKg)).toFixed(2);
  }
  const perBale = positiveFactoryPrice(line?.pricePerBale);
  if (perBale) return toMoney(perBale).toFixed(2);

  const sellingPrice = positiveFactoryPrice(input.sellingPrice);
  // Physical scans can precede pricing. Financial posting rejects unresolved
  // bales before writing any snapshot or voucher.
  return sellingPrice ? toMoney(sellingPrice).toFixed(2) : "0.00";
}
