import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { DaybookEntry } from "./types";
import { formatTxType } from "./daybookUtils";

export const factoryDaybookColumns = defineLoadedTableColumns(
  ["date", "type"] as const,
  { date: "Date", type: "Type" },
  { date: "date", type: "text" },
  {
    date: (row: DaybookEntry) => row.effectiveDate || row.txDate || null,
    type: (row) => formatTxType(row.txType) || null,
  }
);
