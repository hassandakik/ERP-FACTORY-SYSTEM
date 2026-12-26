import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { DaybookEntry } from "./types";
import { formatTxType } from "./daybookUtils";
import { factoryBooksText } from "@/i18n/catalog/factory-books";

export const factoryDaybookColumns = defineLoadedTableColumns(
  ["date", "type"] as const,
  labelSet({ date: "factory-books.date", type: "factory-books.type" }, factoryBooksText),
  { date: "date", type: "text" },
  {
    date: (row: DaybookEntry) => row.effectiveDate || row.txDate || null,
    type: (row) => formatTxType(row.txType) || null,
  }
);
