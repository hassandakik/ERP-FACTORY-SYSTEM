import type { Draft } from "./mhdDraftStorage";
import { details, type Comparison } from "./MhdSales";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";

export type Product = {
  articleCode: string | null;
  code: string;
  name: string;
  active: boolean;
  weightPerBaleKg?: string | null;
  companyId: number;
};
type Line = Draft["lines"][number];
const key = (s: string) => s.trim().toUpperCase();
export function catalog(products: Product[]) {
  const codes = new Map<string, Set<Product>>();
  for (const p of products) {
    if (!p.active || !p.articleCode?.trim()) continue;
    for (const code of [p.articleCode, p.code]) {
      if (!code?.trim()) continue;
      const matches = codes.get(key(code)) ?? new Set<Product>();
      matches.add(p);
      codes.set(key(code), matches);
    }
  }
  return codes;
}
export function review(draft: Draft, products: Product[], source: Record<number, string[]>) {
  const index = catalog(products);
  const counts = new Map<string, number>();
  const rows = Object.values(draft.lines).map((line) => {
    const codes = line.article ? [line.article] : (source[line.stockItemId] ?? [line.stockItemCode]);
    const hits = new Set(
      codes
        .flatMap((code) => Array.from(index.get(key(code)) ?? []))
        .filter((p) => !line.article || key(p.articleCode ?? "") === key(line.article))
    );
    const product = hits.size === 1 ? [...hits][0] : undefined;
    const article = product?.articleCode?.trim() || line.article?.trim() || line.stockItemCode.trim();
    if (article) counts.set(key(article), (counts.get(key(article)) ?? 0) + 1);
    return { line, product, article, ambiguous: hits.size > 1 };
  });
  return rows.map((r) => ({ ...r, issue: issue(r, counts) }));
}
function issue(row: { article: string; ambiguous: boolean }, counts: Map<string, number>) {
  if (row.ambiguous) return locationInventoryText("location-inventory.multipleMatches");
  if (!row.article) return locationInventoryText("location-inventory.chooseArticle");
  if ((counts.get(key(row.article)) ?? 0) > 1) return locationInventoryText("location-inventory.duplicateArticle");
  return "";
}
export function changeLine(d: Draft, line: Line, patch: Partial<Line>) {
  return { ...d, lines: { ...d.lines, [line.stockItemId]: { ...line, ...patch } } };
}
export function suggestion(view: Comparison, id: number, target: number) {
  const result = details(view, id);
  if (result.partial || result.daily === null || !Number.isInteger(target) || target < 1 || target > 365) return null;
  let incoming = 0;
  for (const row of result.rows) {
    const qty = row.metrics?.otw;
    if (qty == null) return null;
    incoming += qty;
  }
  const need = result.daily * target - result.stock - incoming;
  const qty = Math.max(0, Math.ceil(need - 1e-9));
  return qty <= 999999999 ? { qty, incoming, stock: result.stock, daily: result.daily } : null;
}
export async function proformaBook(rows: ReturnType<typeof review>) {
  if (!rows.length || rows.some((r) => r.issue || !r.article || r.line.qty <= 0))
    throw Error(locationInventoryText("location-inventory.reviewAllLinesBefore"));
  const { utils } = await import("@/lib/excelHelper");
  const book = utils.book_new();
  const sheet = utils.json_to_sheet(
    rows.map((r) => ({
      "Article Code": r.article,
      "Product Name": r.product?.name ?? r.line.stockItemName,
      Quantity: r.line.qty,
    }))
  );
  utils.book_append_sheet(book, sheet, "Proforma");
  return book;
}
