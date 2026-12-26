import { baleproductsText } from "@/i18n/catalog/baleproducts";
export function detectedColumnLabels(cols: Record<string, unknown>) {
  return [
    cols.articleCode ? baleproductsText("baleproducts.articleCode2", { articleCode: String(cols.articleCode) }) : null,
    cols.sellingPrice ? baleproductsText("baleproducts.sellPrice2", { sellingPrice: String(cols.sellingPrice) }) : null,
    cols.source ? `Source: "${cols.source}"` : null,
  ]
    .filter(Boolean)
    .join(", ");
}
export function sourceImportNotice(result: {
  created?: number;
  updated?: number;
  sourcesUpdated?: number;
  skippedUnknownSourceCodes?: number;
  skippedBlankSources?: number;
}) {
  return {
    title: baleproductsText("baleproducts.importComplete"),
    description: baleproductsText("baleproducts.createdUpdatedSourcesSaved", {
      created: result.created || 0,
      updated: result.updated || 0,
      sourcesUpdated: result.sourcesUpdated || 0,
      skippedUnknownSourceCodes: result.skippedUnknownSourceCodes || 0,
      skippedBlankSources: result.skippedBlankSources || 0,
    }),
    variant: result.skippedUnknownSourceCodes ? "destructive" : "default",
  } as const;
}

export function productImportNotice(
  result: { created?: number; updated?: number; pricesUpdated?: number; categoriesCreated?: number },
  detectedInfo: string
) {
  const parts = [];
  if (result.created) parts.push(`${result.created} created`);
  if (result.updated) parts.push(`${result.updated} updated`);
  if (result.pricesUpdated) parts.push(`${result.pricesUpdated} with prices`);
  if (result.categoriesCreated) parts.push(`${result.categoriesCreated} categories auto-created`);
  return {
    title: baleproductsText("baleproducts.importComplete"),
    description: (parts.join(", ") || "0 products processed") + (detectedInfo ? ` | Columns: ${detectedInfo}` : ""),
  };
}
