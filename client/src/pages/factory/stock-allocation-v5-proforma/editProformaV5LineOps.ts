import { normalizeFactoryPriceCode, resolveFactoryBalePrice } from "@shared/factoryPriceFallback";
import type { ArticleRow, ExistingLine, AgreedPriceRow, BaleProduct } from "./useEditProformaV5DrawerStateTypes";

type PricingMode = "per_bale" | "per_kg";

export interface EditorLineState {
  quantities: Record<string, string>;
  prices: Record<string, string>;
  modes: Record<string, PricingMode>;
  kgs: Record<string, string>;
}

export function linesToEditorState(lines: ExistingLine[]): EditorLineState {
  const state: EditorLineState = { quantities: {}, prices: {}, modes: {}, kgs: {} };
  for (const line of lines) {
    state.quantities[line.articleCode] = String(line.quantity);
    state.prices[line.articleCode] = line.pricePerBale ?? "";
    if (line.pricingMode === "per_kg") {
      state.modes[line.articleCode] = "per_kg";
      state.kgs[line.articleCode] = line.pricePerKg ?? "";
    }
  }
  return state;
}

export interface SuggestedPriceInput {
  lines: ExistingLine[];
  priceList: AgreedPriceRow[];
  products: Map<string, BaleProduct>;
  articleRows: ArticleRow[];
  previousSuggestions: Record<string, string>;
}

export function computeSuggestedPrices({
  lines,
  priceList,
  products,
  articleRows,
  previousSuggestions,
}: SuggestedPriceInput) {
  const existingCodes = new Set(lines.map((line) => normalizeFactoryPriceCode(line.articleCode)));
  const agreements = new Map(priceList.map((row) => [normalizeFactoryPriceCode(row.article_code), row.price_per_bale]));
  const suggestions: Record<string, string> = {};
  for (const row of articleRows) {
    const key = normalizeFactoryPriceCode(row.articleCode);
    if (existingCodes.has(key)) continue;
    const product = products.get(key);
    const price = resolveFactoryBalePrice({
      agreedPrice:
        agreements.get(key) ??
        agreements.get(normalizeFactoryPriceCode(product?.articleCode)) ??
        agreements.get(normalizeFactoryPriceCode(product?.code)),
      sellingPrice: product?.sellingPrice,
    });
    if (price) suggestions[row.articleCode] = price;
  }
  const previous = Object.fromEntries(
    Object.entries(previousSuggestions).filter(([code]) => !existingCodes.has(normalizeFactoryPriceCode(code)))
  );
  return { suggestions, previous };
}

export interface LineChangeContext {
  quantities: Record<string, string>;
  prices: Record<string, string>;
  pricingModes: Record<string, PricingMode>;
  kgPrices: Record<string, string>;
  lineMap: Map<string, ExistingLine>;
}

interface LineValues {
  validQty: number;
  mode: PricingMode;
  kgPrice: string;
  effectivePrice: string;
}

function readLineValues(row: ArticleRow, ctx: LineChangeContext): LineValues {
  const rawQty = ctx.quantities[row.articleCode] ?? "";
  const qty = parseInt(rawQty);
  const validQty = !isNaN(qty) && qty > 0 ? qty : 0;
  const price = ctx.prices[row.articleCode] ?? "0";
  const mode = ctx.pricingModes[row.articleCode] ?? "per_bale";
  const kgPrice = ctx.kgPrices[row.articleCode] ?? "0";
  const effectivePrice = mode === "per_kg" ? "0" : price;
  return { validQty, mode, kgPrice, effectivePrice };
}

function existingLineChanged(existing: ExistingLine, v: LineValues) {
  const existingMode = existing.pricingMode ?? "per_bale";
  const existingKgPrice = existing.pricePerKg ?? null;
  return (
    v.validQty !== existing.quantity ||
    v.effectivePrice !== existing.pricePerBale ||
    v.mode !== existingMode ||
    (v.mode === "per_kg" && v.kgPrice !== (existingKgPrice ?? ""))
  );
}

type LinePrice = Pick<LineValues, "effectivePrice" | "mode" | "kgPrice">;

function linePriceFields({ effectivePrice, mode, kgPrice }: LinePrice) {
  return {
    pricePerBale: effectivePrice,
    pricingMode: mode,
    pricePerKg: mode === "per_kg" ? kgPrice : null,
  };
}

type LinePriceFields = ReturnType<typeof linePriceFields>;

/** Everything one save changes on the proforma's lines; the server applies all of it or nothing. */
export interface ProformaLineChanges {
  create: (LinePriceFields & {
    articleCode: string;
    productName: string;
    quantity: number;
    productionPricePerBale: string;
  })[];
  update: (LinePriceFields & { id: number; quantity: number })[];
  remove: number[];
}

/** The line changes the editor holds, or null when no line changed. */
export function collectLineChanges(articleRows: ArticleRow[], ctx: LineChangeContext): ProformaLineChanges | null {
  const changes: ProformaLineChanges = { create: [], update: [], remove: [] };
  for (const row of articleRows) {
    const v = readLineValues(row, ctx);
    const existing = ctx.lineMap.get(row.articleCode);
    if (existing && v.validQty === 0) {
      changes.remove.push(existing.id);
    } else if (existing && existingLineChanged(existing, v)) {
      changes.update.push({ id: existing.id, quantity: v.validQty, ...linePriceFields(v) });
    } else if (!existing && v.validQty > 0) {
      changes.create.push({
        articleCode: row.articleCode,
        productName: row.productName,
        quantity: v.validQty,
        productionPricePerBale: "0",
        ...linePriceFields({ ...v, effectivePrice: v.effectivePrice || "0" }),
      });
    }
  }
  return changes.create.length + changes.update.length + changes.remove.length > 0 ? changes : null;
}

export function catalogPrices(
  products: Map<string, BaleProduct>,
  articleRows: ArticleRow[],
  field: "sellingPrice" | "productionPrice"
) {
  const next: Record<string, string> = {};
  for (const row of articleRows) {
    const value = products.get(row.articleCode)?.[field];
    if (value && parseFloat(value) > 0) next[row.articleCode] = value;
  }
  return next;
}
