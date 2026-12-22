export function readProductCode(row: Record<string, unknown>, articleCode: string) {
  const code = (row.code || row.Code || row.product_code || articleCode) as string;
  const description = (row.description || row.Description || "") as string;
  const weightPerBaleKg = row.weightPerBaleKg || row.weight_per_bale_kg || row.weight || undefined;
  return { code, description, weightPerBaleKg };
}

export function resolveCategory(row: Record<string, unknown>) {
  const categoryName = String(row.category || row.Category || row.category_name || "").trim();

  return categoryName;
}

export function parseArticle(row: Record<string, unknown>, itemNumber: unknown) {
  let articleCode = (row.articleCode || row.article_code || row.ArticleCode || "") as string;
  if (!articleCode && itemNumber) {
    const num = parseInt(String(itemNumber));
    if (!isNaN(num) && num >= 1 && num <= 99) {
      articleCode = `HMD${String(num).padStart(2, "0")}000`;
    }
  }
  return articleCode;
}
