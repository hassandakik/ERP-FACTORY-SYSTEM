/** Local to one comparison. An explicit conflicting PO link vetoes the fallback. */
export function eurogulfComparisonCodes(
  loaded: readonly { barcode: string | null }[],
  links: readonly { source: string; destination: string }[],
) {
  const codes = new Map<string, string>();
  for (const row of loaded) {
    const source = row.barcode?.trim().toUpperCase() ?? "";
    const match = /^(EG\d+)-LSHI$/.exec(source);
    if (match) codes.set(source, match[1]);
  }
  for (const link of links) {
    const source = link.source.trim().toUpperCase();
    if (codes.get(source) !== link.destination.trim().toUpperCase()) codes.delete(source);
  }
  return codes;
}
