import type { HeaderKind } from "@shared/columnHeaderConditions";
import type { ColumnValues } from "@shared/loadedColumnHeaders";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { Worker } from "./FactoryMonthlyProductionWorkersParts";
import { monthText } from "./FactoryMonthlyProductionWorkersParts";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

const numeric = (value: string | number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? String(parsed) : null;
};

export function monthlyWorkerColumns(months: readonly string[]) {
  const fields = ["worker", ...months, "weight", "total"];
  const labels: Record<string, string> = {
    worker: factoryProductionText("factory-production.worker"),
    weight: factoryProductionText("factory-production.weightKg2"),
    total: factoryProductionText("factory-production.totalBales3"),
  };
  const kinds: Record<string, HeaderKind> = { worker: "text", weight: "number", total: "number" };
  const values: Record<string, ColumnValues<Worker, string>[string]> = {
    worker: (row) => row.workerName || null,
    weight: (row) => numeric(row.weightKg),
    total: (row) => numeric(row.quantity),
  };
  for (const month of months) {
    labels[month] = monthText(month);
    kinds[month] = "number";
    values[month] = (row) => numeric(row.monthlyBales[month] ?? 0);
  }
  return defineLoadedTableColumns(fields, labels, kinds, values);
}
