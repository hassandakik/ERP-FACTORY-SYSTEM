/** Spreadsheet and UI helpers for the independent product source label. */
const codeHeaders = new Set(["articlecode", "article_code", "article code", "barcode"]);

export function readProductSource(row: Record<string, unknown>): string | undefined {
  const key = Object.keys(row).find((name) => name.trim().toLowerCase() === "source");
  if (!key || row[key] == null) return undefined;
  return String(row[key]).trim() || undefined;
}

export function isProductSourceOnlyRow(row: Record<string, unknown>, hasSourceColumn: boolean): boolean {
  if (!hasSourceColumn) return false;
  return Object.entries(row).every(([key, value]) => {
    const name = key.trim().toLowerCase();
    return value == null || String(value).trim() === "" || name === "source" || codeHeaders.has(name);
  });
}

export function productSourceOptions(products: readonly { source?: string | null }[]): string[] {
  const sources = new Map<string, string>();
  for (const product of products) {
    const name = product.source?.trim();
    if (name && !sources.has(name.toLowerCase())) sources.set(name.toLowerCase(), name);
  }
  return Array.from(sources.values()).sort((a, b) => a.localeCompare(b));
}
