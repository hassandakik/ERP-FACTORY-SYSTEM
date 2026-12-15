import { API } from "@/lib/api/endpoints";
import { apiRequest } from "@/lib/queryClient";
import { normalizeFactoryPriceCode, resolveFactoryBalePrice } from "@shared/factoryPriceFallback";
import type { ArticleRow, ExistingLine, AgreedPriceRow, BaleProduct } from "./useEditProformaV5DrawerStateTypes";

const PROFORMA_LINES_PATH = API.factory.customerProformaLines.path;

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

export interface LineOpContext {
  proformaId: number;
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

function readLineValues(row: ArticleRow, ctx: LineOpContext): LineValues {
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

function existingLineOp(existing: ExistingLine, v: LineValues): Promise<unknown> | null {
  if (v.validQty === 0) {
    return apiRequest("DELETE", `${PROFORMA_LINES_PATH}/${existing.id}`, undefined);
  }
  if (!existingLineChanged(existing, v)) return null;
  return apiRequest("PUT", `${PROFORMA_LINES_PATH}/${existing.id}`, {
    quantity: v.validQty,
    pricePerBale: v.effectivePrice,
    pricingMode: v.mode,
    pricePerKg: v.mode === "per_kg" ? v.kgPrice : null,
  });
}

/** Builds the save request for one article row, or null when nothing changes. */
export function buildLineOp(row: ArticleRow, ctx: LineOpContext): Promise<unknown> | null {
  const v = readLineValues(row, ctx);
  const existing = ctx.lineMap.get(row.articleCode);
  if (existing) return existingLineOp(existing, v);
  if (v.validQty <= 0) return null;
  return apiRequest("POST", PROFORMA_LINES_PATH, {
    proformaId: ctx.proformaId,
    articleCode: row.articleCode,
    productName: row.productName,
    quantity: v.validQty,
    pricePerBale: v.effectivePrice || "0",
    productionPricePerBale: "0",
    pricingMode: v.mode,
    pricePerKg: v.mode === "per_kg" ? v.kgPrice : null,
  });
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
