import { factoryContainersText } from "@/i18n/catalog/factory-containers";
/** Read-only sales-price benchmark. Amounts are USD merchandise values, not accounting profit. */
export type ComparisonKind = "proforma" | "invoice";
export interface ComparisonLine {
  articleCode: string;
  name: string;
  quantity: number | null;
  documentAmount: number | null;
}
export interface CatalogPrice {
  companyId?: number;
  articleCode?: string | null;
  sellingPrice?: string | number | null;
  categoryId?: number | null;
  active?: boolean;
  weightPerBaleKg?: string | number | null;
}
export interface ComparisonRow extends ComparisonLine {
  documentUnit: number | null;
  currentUnit: number | null;
  currentAmount: number | null;
  difference: number | null;
  status: string;
  categoryId?: number | null;
  active?: boolean;
  weightPerBaleKg?: number | null;
}
export function numberOrNull(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const key = (value: string | null | undefined) => (value ?? "").trim().toUpperCase();

export function proformaLine(line: {
  articleCode: string;
  productName: string;
  quantity: number;
  pricePerBale: string;
  pricingMode?: string | null;
  pricePerKg?: string | null;
  weightPerBaleKg?: string | null;
}): ComparisonLine {
  const quantity = numberOrNull(line.quantity);
  let unit = numberOrNull(line.pricePerBale);
  if (line.pricingMode?.toLowerCase() === "per_kg") {
    const kg = numberOrNull(line.weightPerBaleKg);
    const rate = numberOrNull(line.pricePerKg);
    unit = kg !== null && kg > 0 && rate !== null ? kg * rate : null;
  }
  return {
    articleCode: line.articleCode,
    name: line.productName,
    quantity,
    documentAmount: quantity !== null && unit !== null ? money(quantity * unit) : null,
  };
}
function comparisonStatus(input: {
  valid: boolean;
  candidateCount: number;
  priced: boolean;
  difference: number | null;
}): string {
  if (!input.valid) return factoryContainersText("factory-containers.invalidDocumentLine");
  if (input.candidateCount > 1) return factoryContainersText("factory-containers.ambiguousArticle");
  if (!input.candidateCount) return factoryContainersText("factory-containers.articleNotFound");
  if (!input.priced) return factoryContainersText("factory-containers.currentPriceMissing");
  const difference = input.difference ?? 0;
  if (difference > 0) return factoryContainersText("factory-containers.currentAboveDocument");
  if (difference < 0) return factoryContainersText("factory-containers.currentBelowDocument");
  return factoryContainersText("factory-containers.onTarget");
}

/** Category, active flag and bale weight, known only when exactly one catalog product matches. */
function catalogFields(candidates: readonly CatalogPrice[]) {
  return {
    categoryId: candidates.length === 1 ? (candidates[0].categoryId ?? null) : null,
    active: candidates.length === 1 ? candidates[0].active : undefined,
    weightPerBaleKg: candidates.length === 1 ? numberOrNull(candidates[0].weightPerBaleKg) : null,
  };
}

export function compareDocument(lines: readonly ComparisonLine[], catalog: readonly CatalogPrice[]) {
  const prices = new Map<string, CatalogPrice[]>();
  for (const product of catalog) {
    const code = key(product.articleCode);
    if (code) prices.set(code, [...(prices.get(code) ?? []), product]);
  }
  const rows: ComparisonRow[] = lines.map((line) => {
    const candidates = prices.get(key(line.articleCode)) ?? [];
    const currentUnit = candidates.length === 1 ? numberOrNull(candidates[0].sellingPrice) : null;
    const priced = currentUnit !== null && currentUnit > 0;
    const { quantity, documentAmount } = line;
    const valid = quantity !== null && quantity > 0 && documentAmount !== null;
    const currentAmount = priced && valid ? money(quantity * currentUnit) : null;
    const difference = currentAmount !== null && documentAmount !== null ? money(currentAmount - documentAmount) : null;
    return {
      ...line,
      documentUnit: valid ? documentAmount / quantity : null,
      currentUnit: priced ? currentUnit : null,
      currentAmount,
      difference,
      ...catalogFields(candidates),
      status: comparisonStatus({ valid, candidateCount: candidates.length, priced, difference }),
    };
  });
  return summarizeComparison(rows);
}

export function summarizeComparison(rows: readonly ComparisonRow[]) {
  const matched = rows.filter((r) => r.difference !== null);
  const sum = (values: number[]) => money(values.reduce((a, b) => a + b, 0));
  const documentTotal = rows.every((r) => r.documentAmount !== null)
    ? sum(rows.map((r) => r.documentAmount ?? 0))
    : null;
  const matchedDocument = sum(matched.map((r) => r.documentAmount ?? 0));
  const currentTotal = sum(matched.map((r) => r.currentAmount ?? 0));
  return {
    rows,
    documentTotal,
    matchedDocument,
    currentTotal,
    difference: money(currentTotal - matchedDocument),
    complete: rows.length > 0 && matched.length === rows.length,
    unmatched: rows.length - matched.length,
    quantity: rows.every((r) => r.quantity !== null) ? rows.reduce((s, r) => s + (r.quantity ?? 0), 0) : null,
  };
}
