export function detectedColumnLabels(cols: Record<string, unknown>) {
  return [
    cols.articleCode ? `Article Code: "${cols.articleCode}"` : null,
    cols.sellingPrice ? `Sell Price: "${cols.sellingPrice}"` : null,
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
    title: "Import Complete",
    description: `${result.created || 0} created, ${result.updated || 0} updated, ${result.sourcesUpdated || 0} sources saved. ${result.skippedUnknownSourceCodes || 0} unknown codes and ${result.skippedBlankSources || 0} blank sources skipped.`,
    variant: result.skippedUnknownSourceCodes ? "destructive" : "default",
  } as const;
}
