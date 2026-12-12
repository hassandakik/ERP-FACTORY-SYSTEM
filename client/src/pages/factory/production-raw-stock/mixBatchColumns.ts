import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { MixBatchRow } from "./MixBatchListTypes";

/*
 * /api/factory/mix-batches returns every mix batch of the Factory company (no
 * row limit). Batch Code, Name, Date and Total (kg) rules run before the
 * 15-batch preview, so "Show all" counts the matching batches. The Combined
 * Total row, the cost analysis export and the daily report keep every batch.
 * Recorded Cost/kg is a cost and is never a facet.
 */
export const mixBatchColumns = defineLoadedTableColumns(
  ["code", "name", "date", "total"] as const,
  { code: "Batch Code", name: "Name", date: "Date", total: "Total (kg)" },
  { code: "text", name: "text", date: "date", total: "number" },
  {
    code: (row: MixBatchRow) => row.batchCode?.trim() || null,
    name: (row: MixBatchRow) => row.name?.trim() || null,
    date: (row: MixBatchRow) => (row.batchDate || row.createdAt || "").slice(0, 10) || null,
    total: (row: MixBatchRow) => {
      const kg = parseFloat(row.totalWeightKg);
      return Number.isFinite(kg) ? String(kg) : null;
    },
  }
);
