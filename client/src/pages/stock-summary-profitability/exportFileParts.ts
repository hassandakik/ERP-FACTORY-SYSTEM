/** What an export of this report holds, whatever it is written to. */

export interface ExportCell {
  /** What the screen shows. */
  text: string;
  /** The exact figure behind it, for Excel. Null when there is no single figure. */
  amount?: string | null;
  /** The unit of a quantity that is one figure. */
  unit?: string;
}

export interface ExportColumn {
  label: string;
  kind: "text" | "money" | "quantity" | "percent";
}

export interface ExportRow {
  cells: ExportCell[];
  /** The name of the group an item row stands under; Excel repeats it, paper indents the row instead. */
  parent?: string;
  strong?: boolean;
}

export interface ExportTable {
  title: string;
  columns: ExportColumn[];
  rows: ExportRow[];
  total?: ExportCell[];
}

export interface ExportFile {
  title: string;
  subtitle: string;
  currency: string;
  period: { from: string; to: string };
  filters: { label: string; value: string }[];
  notes: string[];
  tables: ExportTable[];
  words: { notes: string; unit: string; group: string };
}

export const isFigure = (column: ExportColumn) => column.kind !== "text";
export const facts = (file: ExportFile) => file.filters.map(({ label, value }) => `${label}: ${value}`).join("   ");
