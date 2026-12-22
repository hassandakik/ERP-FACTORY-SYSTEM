function localDateLabel(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function sheetCell(value: unknown) {
  if (value == null || value === "") return null;
  if (value instanceof Date) return localDateLabel(value);
  const number = Number(value);
  return isNaN(number) ? String(value).trim() : number;
}

// Column zero holds the row label. Header width controls truncation and padding.
export function parseFactorySheetRows(rawData: unknown[][]) {
  const columns = (rawData[0] ?? []).slice(1).map((header) => (header == null ? "" : String(header)));
  const rows: { label: string; cells: (number | string | null)[] }[] = [];
  for (let index = 1; index < rawData.length; index++) {
    const row = rawData[index] ?? [];
    if (!row.some((value) => value != null && value !== "")) continue;
    const first = row[0];
    const label = first == null ? "" : first instanceof Date ? localDateLabel(first) : String(first).trim();
    const cells = row.slice(1).map(sheetCell);
    while (cells.length < columns.length) cells.push(null);
    rows.push({ label, cells: cells.slice(0, columns.length) });
  }
  return { columns, rows };
}
