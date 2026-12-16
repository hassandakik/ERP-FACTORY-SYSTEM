// Extracted from ./FactoryMonthlyProductionWorkers.tsx
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import {
  monthText,
  useFactoryMonthlyProductionWorkersState,
  type Worker,
} from "./FactoryMonthlyProductionWorkersParts";

export function renderRowsExportMenu(
  data: ReturnType<typeof useFactoryMonthlyProductionWorkersState>["data"],
  filtered: Worker[]
) {
  return (
    <RowsExportMenu
      title={`Monthly Production by Worker ${data?.product.articleCode ?? ""}`}
      sheetName="Workers"
      rows={filtered}
      columns={[
        { header: "Worker", value: (worker) => worker.workerName },
        ...(data?.months ?? []).map((month) => ({
          header: monthText(month),
          value: (worker: Worker) => worker.monthlyBales[month] ?? 0,
          type: "number" as const,
        })),
        { header: "Weight (kg)", value: (worker) => Number(worker.weightKg), type: "number" },
        { header: "Total bales", value: (worker) => worker.quantity, type: "number" },
      ]}
      footer={
        data
          ? [
              "Total (all workers)",
              ...data.months.map((month) =>
                data.workers.reduce((sum, worker) => sum + (worker.monthlyBales[month] ?? 0), 0)
              ),
              Number(data.totalWeightKg),
              data.totalBales,
            ]
          : undefined
      }
      filters={data ? [{ label: "Product", value: `${data.product.name} (${data.product.articleCode})` }] : undefined}
      resource="factory.production"
    />
  );
}
