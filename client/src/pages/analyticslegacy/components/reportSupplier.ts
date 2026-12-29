type SupplierRow = { supplierId: number | null; supplierName: string | null };

function cleanName(row: SupplierRow) {
  return row.supplierName?.trim().replace(/\s+/g, " ") ?? "";
}

// Linked POs and local containers can have different account IDs for one legal name.
// These keys are only for report controls and subtotals, never for posting.
export function reportSupplierKey(row: SupplierRow) {
  const name = cleanName(row);
  return name ? "name:" + name.toLowerCase() : "id:" + (row.supplierId ?? "none");
}

export function reportSupplierOptions(rows: SupplierRow[], fallback: string) {
  const names = new Map<string, string>();
  for (const row of rows) {
    const key = reportSupplierKey(row);
    if (!names.has(key)) names.set(key, cleanName(row) || fallback);
  }
  return [...names.entries()].sort((a, b) => a[1].localeCompare(b[1]));
}

export function withReportSupplierNames<T extends SupplierRow>(rows: T[]): T[] {
  const names = new Map<string, string>();
  return rows.map((row) => {
    const key = reportSupplierKey(row);
    const supplierName = names.get(key) ?? cleanName(row);
    names.set(key, supplierName);
    return supplierName === row.supplierName ? row : { ...row, supplierName };
  });
}
