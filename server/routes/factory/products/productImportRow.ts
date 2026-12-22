import { toMoney } from "../../../lib/money";

type ProductRow = Record<string, unknown>;

export function detectProductColumns(rows: ProductRow[]) {
  const firstRow = rows[0] || {};
  const detectedArticleCodeCol =
    Object.keys(firstRow).find((k) =>
      ["articlecode", "article_code", "article code", "barcode"].includes(k.toLowerCase())
    ) || null;
  const detectedProductionPriceCol =
    Object.keys(firstRow).find((k) =>
      ["production price", "productionprice", "production_price", "cost price", "costprice", "cost_price"].includes(
        k.toLowerCase()
      )
    ) || null;
  const detectedSellingPriceCol =
    Object.keys(firstRow).find((k) => ["selling price", "sellingprice", "selling_price"].includes(k.toLowerCase())) ||
    null;

  return { detectedArticleCodeCol, detectedProductionPriceCol, detectedSellingPriceCol };
}

export function readArticleCode(row: ProductRow, sourceOnly: boolean) {
  const articleCode = String(
    row.articleCode ||
      row.article_code ||
      row.ArticleCode ||
      row["Article Code"] ||
      (sourceOnly ? row.barcode || row.Barcode : "") ||
      ""
  ).trim();
  return articleCode;
}

function readWeight(row: ProductRow) {
  const weightPerBaleKg =
    row.weightPerBaleKg ||
    row.weight_per_bale_kg ||
    row.WeightPerBaleKg ||
    row["Weight Per Bale"] ||
    row.weight ||
    null;
  return weightPerBaleKg;
}

function price(row: ProductRow, keys: readonly string[]) {
  for (const key of keys) {
    const value = row[key];
    if (value != null) return value === "" ? null : String(toMoney(String(value)).toNumber());
  }
  return null;
}

export function readProductDetails(row: ProductRow, articleCode: string) {
  const name = productName(row, articleCode);
  const description = String(row.description || row.Description || "").trim() || null;
  const categoryName = String(row.category || row.Category || row.categoryName || "").trim();

  const weightPerBaleKg = readWeight(row);
  const sellingPrice = price(row, ["selling price", "sellingPrice", "selling_price", "Selling Price", "SELLING PRICE"]);
  const productionPrice = price(row, [
    "production price",
    "productionPrice",
    "production_price",
    "Production Price",
    "PRODUCTION PRICE",
    "cost price",
    "costPrice",
    "cost_price",
    "Cost Price",
  ]);
  return { name, description, categoryName, weightPerBaleKg, sellingPrice, productionPrice };
}

export function hasPositivePrice({ productionPrice, sellingPrice }: ReturnType<typeof readProductDetails>) {
  const hasPriceData =
    (productionPrice !== null && toMoney(productionPrice).toNumber() > 0) ||
    (sellingPrice !== null && toMoney(sellingPrice).toNumber() > 0);
  return hasPriceData;
}

function productName(row: ProductRow, articleCode: string) {
  return String(row.name || row.Name || row.productName || row["Product Name"] || articleCode).trim();
}
