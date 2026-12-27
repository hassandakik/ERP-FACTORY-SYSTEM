import type { DataTableColumn } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { factoryStaffText } from "@/i18n/catalog/factory-staff";
import { formatQuantity } from "@/lib/format";
import { formatUsdOrZero } from "@/lib/moneyDisplay";
import { sumRows } from "@/lib/sumRows";
import type { useFactoryWorkerDetailModel } from "./useFactoryWorkerDetailModel";

type Model = ReturnType<typeof useFactoryWorkerDetailModel>;
type WorkerBale = NonNullable<Model["bales"]>[number];

/** The bales a worker produced, with their weight and cost added up. */
export function workerBaleTableColumns(formatDate: Model["formatDate"]): DataTableColumn<WorkerBale>[] {
  return [
    {
      id: "code",
      header: factoryStaffText("factory-staff.baleCode"),
      className: "font-medium text-sm",
      cellProps: (bale) => ({ "data-testid": `text-bale-code-${bale.id}` }),
      cell: (bale) => bale.baleCode,
    },
    {
      id: "product",
      header: factoryStaffText("factory-staff.product"),
      className: "text-sm",
      cell: (bale) => bale.productName || "—",
    },
    {
      id: "weight",
      header: factoryStaffText("factory-staff.weightKg"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (bale) => parseFloat(bale.weightKg).toFixed(3),
      total: (rows) =>
        formatQuantity(
          sumRows(rows, (bale) => bale.weightKg),
          3,
          3
        ),
    },
    {
      id: "cost",
      header: factoryStaffText("factory-staff.cost"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (bale) => formatUsdOrZero(bale.totalCost),
      total: (rows) => formatUsdOrZero(sumRows(rows, (bale) => bale.totalCost)),
    },
    {
      id: "status",
      header: factoryStaffText("factory-staff.status"),
      cell: (bale) => (
        <Badge
          variant={bale.status === "FINALIZED" || bale.status === "IN_STOCK" ? "default" : "secondary"}
          className="text-xs"
        >
          {bale.status}
        </Badge>
      ),
    },
    {
      id: "date",
      header: factoryStaffText("factory-staff.date2"),
      className: "text-sm whitespace-nowrap",
      cell: (bale) => formatDate(bale.finalizedAt),
    },
  ];
}
