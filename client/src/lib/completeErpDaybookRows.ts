import type { DaybookRow } from "@/pages/daybook/types";

export interface CompleteDaybookPage {
  items?: DaybookRow[];
  total?: number;
  totalPages?: number;
}

export async function collectCompleteDaybookRows(
  load: (page: number) => Promise<CompleteDaybookPage>,
  maximumPages = 1000
): Promise<DaybookRow[]> {
  const rows: DaybookRow[] = [];
  for (let page = 1; page <= maximumPages; page++) {
    const batch = await load(page);
    if (!Array.isArray(batch.items) || !Number.isSafeInteger(batch.total) || !Number.isSafeInteger(batch.totalPages))
      throw new Error("Invalid complete Daybook response");
    rows.push(...batch.items);
    if (page >= Number(batch.totalPages)) {
      const ids = new Set(rows.map((row) => `${row._type}:${row.data.id}`));
      if (rows.length !== Number(batch.total) || ids.size !== rows.length)
        throw new Error("Incomplete or duplicate Daybook rows");
      return rows;
    }
  }
  throw new Error("Too many Daybook rows; narrow the selected period");
}
