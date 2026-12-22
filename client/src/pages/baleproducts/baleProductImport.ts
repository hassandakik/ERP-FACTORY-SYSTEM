import { isProductSourceOnlyRow, readProductSource } from "@shared/factoryProductSource";

export function readBaleWeight(row: Record<string, unknown>) {
  return (
    (row["Weight Per Bale"] || row.weightPerBaleKg || row.weight_per_bale_kg || row.weight || "").toString() ||
    undefined
  );
}

export function readProductName(row: Record<string, unknown>) {
  return (row["Name"] || row.name || row.Name || row["Product Name"] || row.product_name || "").toString().trim();
}

export function readItemIdentity(row: Record<string, unknown>, hasSourceColumn: boolean) {
  const itemNumber = readItemNumber(row);
  const source = readProductSource(row);
  const sourceOnly = isProductSourceOnlyRow(row, hasSourceColumn);
  const code = (
    row["Article Code"] ||
    row.articleCode ||
    row.article_code ||
    row.ArticleCode ||
    (sourceOnly ? row.barcode || row.Barcode : "") ||
    ""
  )
    .toString()
    .trim();
  return { source, sourceOnly, articleCode: code || fallbackArticleCode(itemNumber) };
}

function fallbackArticleCode(itemNumber: unknown) {
  if (!itemNumber) return "";
  const num = parseInt(String(itemNumber));
  return !isNaN(num) && num >= 1 && num <= 99 ? `HMD${String(num).padStart(2, "0")}000` : "";
}

function readItemNumber(row: Record<string, unknown>) {
  return row.itemNumber || row.item_number || row.ItemNumber;
}
