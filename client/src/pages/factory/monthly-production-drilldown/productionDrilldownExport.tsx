// Extracted from ./FactoryMonthlyProductionWorkers.tsx
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import {
  monthText,
  useFactoryMonthlyProductionWorkersState,
  type Worker,
} from "./FactoryMonthlyProductionWorkersParts";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

export function renderRowsExportMenu(
  data: ReturnType<typeof useFactoryMonthlyProductionWorkersState>["data"],
  filtered: Worker[]
) {
  return (
    <RowsExportMenu
      title={factoryProductionText("factory-production.monthlyProductionByWorker2", {
        articleCode: String(data?.product.articleCode ?? ""),
      })}
      sheetName={factoryProductionText("factory-production.workers2")}
      rows={filtered}
      columns={[
        { header: factoryProductionText("factory-production.worker"), value: (worker) => worker.workerName },
        ...(data?.months ?? []).map((month) => ({
          header: monthText(month),
          value: (worker: Worker) => worker.monthlyBales[month] ?? 0,
          type: "number" as const,
        })),
        {
          header: factoryProductionText("factory-production.weightKg2"),
          value: (worker) => Number(worker.weightKg),
          type: "number",
        },
        {
          header: factoryProductionText("factory-production.totalBales3"),
          value: (worker) => worker.quantity,
          type: "number",
        },
      ]}
      footer={
        data
          ? [
              factoryProductionText("factory-production.totalAllWorkers"),
              ...data.months.map((month) =>
                data.workers.reduce((sum, worker) => sum + (worker.monthlyBales[month] ?? 0), 0)
              ),
              Number(data.totalWeightKg),
              data.totalBales,
            ]
          : undefined
      }
      filters={
        data
          ? [
              {
                label: factoryProductionText("factory-production.product"),
                value: `${data.product.name} (${data.product.articleCode})`,
              },
            ]
          : undefined
      }
      resource="factory.production"
    />
  );
}
