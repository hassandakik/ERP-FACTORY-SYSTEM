export const REPORT_IMPORT_LIMITS = {
  uploadBytes: 10 * 1024 * 1024,
  expandedBytes: 48 * 1024 * 1024,
  entryBytes: 16 * 1024 * 1024,
  entries: 512,
  xmlNodes: 250000,
  xmlDepth: 64,
  cells: 100000,
  rows: 50000,
  columns: 512,
  mergeCells: 100000,
  worksheets: 32,
  formulaChars: 8192,
  inventoryBytes: 12 * 1024 * 1024,
} as const;

export class ReportImportError extends Error {
  constructor(
    readonly code: "INVALID_XLSX" | "UNSAFE_XLSX" | "IMPORT_LIMIT" | "UNSUPPORTED_XLSX",
    message: string
  ) {
    super(message);
    this.name = "ReportImportError";
  }
}
export function invalid(): never {
  throw new ReportImportError("INVALID_XLSX", "Malformed XLSX package");
}
export function limit(): never {
  throw new ReportImportError("IMPORT_LIMIT", "Workbook exceeds import resource limits");
}
export function unsafe(): never {
  throw new ReportImportError("UNSAFE_XLSX", "Workbook contains unsupported active content");
}
