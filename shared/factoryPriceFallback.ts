/** Missing prices include the decimal zero strings returned by PostgreSQL. */
export function positiveFactoryPrice(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const price = String(value).trim();
  const number = Number(price);
  return price !== "" && Number.isFinite(number) && number > 0 ? price : null;
}

export function normalizeFactoryPriceCode(value: unknown): string {
  return String(value ?? "").trim().toUpperCase();
}

export interface FactoryPriceDefaults {
  agreedPrice?: unknown;
  sellingPrice?: unknown;
}

export function resolveFactoryBalePrice(
  prices: FactoryPriceDefaults & { itemPrice?: unknown }
): string | null {
  return positiveFactoryPrice(prices.itemPrice)
    ?? positiveFactoryPrice(prices.agreedPrice)
    ?? positiveFactoryPrice(prices.sellingPrice);
}

/** Refresh auto-filled suggestions while retaining prices the user changed. */
export function applyFactoryPriceSuggestions(
  prices: Record<string, string>,
  previousSuggestions: Record<string, string>,
  suggestions: Record<string, string>
): Record<string, string> {
  const next = { ...prices };
  let changed = false;
  for (const code of new Set([...Object.keys(previousSuggestions), ...Object.keys(suggestions)])) {
    if (positiveFactoryPrice(prices[code]) && prices[code] !== previousSuggestions[code]) continue;
    if (suggestions[code] === prices[code]) continue;
    if (suggestions[code]) next[code] = suggestions[code];
    else delete next[code];
    changed = true;
  }
  return changed ? next : prices;
}

/** Resolve a document line without ever treating a per-bale price as a kg rate. */
export function resolveFactoryProformaPricing(
  line: { articleCode: string; pricePerBale?: unknown; pricingMode?: unknown; pricePerKg?: unknown },
  defaults: FactoryPriceDefaults
): { pricingMode: "per_bale" | "per_kg"; pricePerBale: string; pricePerKg: string | null } {
  if (line.pricingMode === "per_kg") {
    const pricePerKg = positiveFactoryPrice(line.pricePerKg);
    if (!pricePerKg) throw new Error(`Enter a price per kg for ${line.articleCode} before saving the proforma`);
    return { pricingMode: "per_kg", pricePerBale: "0", pricePerKg };
  }
  const pricePerBale = resolveFactoryBalePrice({ itemPrice: line.pricePerBale, ...defaults });
  if (!pricePerBale) {
    throw new Error(`No price is available for ${line.articleCode}. Enter an item price, save an agreed price, or set its selling price before saving the proforma`);
  }
  return { pricingMode: "per_bale", pricePerBale, pricePerKg: null };
}
