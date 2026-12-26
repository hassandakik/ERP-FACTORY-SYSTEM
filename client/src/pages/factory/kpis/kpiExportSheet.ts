import type { RowsExportSheet } from "@/components/export/RowsExportMenu";
import type { DailyProduction, KpiTab, MixEfficiency, WorkerPerformance } from "./useFactoryKpisState";
import { factoryProductionText } from "@/i18n/catalog/factory-production";
interface ActiveTabSheetOptions {
  activeTab: KpiTab | undefined;
  daily: DailyProduction[] | undefined;
  workers: WorkerPerformance[] | undefined;
  mixes: MixEfficiency[] | undefined;
  formatDisplayDate: (date: string) => string;
}

function dailySheet(
  daily: ActiveTabSheetOptions["daily"],
  formatDisplayDate: ActiveTabSheetOptions["formatDisplayDate"]
): RowsExportSheet<unknown> {
  return {
    name: "Daily Production",
    rows: daily ?? [],
    columns: [
      {
        header: factoryProductionText("factory-production.date"),
        value: (row: DailyProduction) => (row.date ? formatDisplayDate(row.date) : "—"),
      },
      {
        header: factoryProductionText("factory-production.balesProduced"),
        value: (row: DailyProduction) => row.balesProduced,
        type: "number",
      },
      {
        header: factoryProductionText("factory-production.kgPressed"),
        value: (row: DailyProduction) => row.kgPressed,
        type: "number",
      },
      {
        header: factoryProductionText("factory-production.wasteKg"),
        value: (row: DailyProduction) => row.wasteKg,
        type: "number",
      },
    ],
  };
}

function workersSheet(workers: ActiveTabSheetOptions["workers"]): RowsExportSheet<unknown> {
  return {
    name: "Worker Performance",
    rows: (workers ?? []).map((worker, idx) => ({ ...worker, rank: idx + 1 })),
    columns: [
      { header: "#", value: (row: WorkerPerformance & { rank: number }) => row.rank, type: "number" },
      {
        header: factoryProductionText("factory-production.workerName"),
        value: (row: WorkerPerformance) => row.workerName,
      },
      {
        header: factoryProductionText("factory-production.balesCount"),
        value: (row: WorkerPerformance) => row.balesCount,
        type: "number",
      },
      {
        header: factoryProductionText("factory-production.totalKg"),
        value: (row: WorkerPerformance) => row.totalKg,
        type: "number",
      },
    ],
  };
}

/** The open tab's table, exactly as shown, for the Export menu. */
export function activeTabSheet({
  activeTab,
  daily,
  workers,
  mixes,
  formatDisplayDate,
}: ActiveTabSheetOptions): RowsExportSheet<unknown> | null {
  if (activeTab === "daily") return dailySheet(daily, formatDisplayDate);
  if (activeTab === "workers") return workersSheet(workers);
  if (activeTab !== "mixes") return null;
  return {
    name: "Mix Efficiency",
    rows: mixes ?? [],
    columns: [
      {
        header: factoryProductionText("factory-production.mixBatchId"),
        value: (mix: MixEfficiency) => mix.mixBatchId,
      },
      {
        header: factoryProductionText("factory-production.totalInputKg"),
        value: (mix: MixEfficiency) => mix.totalInputKg,
        type: "number",
      },
      {
        header: factoryProductionText("factory-production.totalOutputKg"),
        value: (mix: MixEfficiency) => mix.totalOutputKg,
        type: "number",
      },
      {
        header: factoryProductionText("factory-production.wasteKg"),
        value: (mix: MixEfficiency) => mix.wasteKg,
        type: "number",
      },
      {
        header: factoryProductionText("factory-production.waste2"),
        value: (mix: MixEfficiency) => `${(mix.wastePct ?? 0).toFixed(1)}%`,
      },
    ],
  };
}
