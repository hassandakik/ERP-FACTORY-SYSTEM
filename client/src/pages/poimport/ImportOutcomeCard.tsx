import { formatUsd } from "@/lib/moneyDisplay";
import { formatQuantity } from "@/lib/format";
// Extracted from ./PropertiesIntercompanyPOImport.tsx
import type { WorkbookPreview } from "./PropertiesIntercompanyPOImportTypes";
import { PackageCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { usePropertiesIntercompanyPOImportState } from "./usePropertiesIntercompanyPOImportState";
import { poimportText } from "@/i18n/catalog/poimport";
import { sumRows } from "@/lib/sumRows";

export const currency = (amount: number | string) => formatUsd(Number(amount));

export function renderDataTable(container: WorkbookPreview["containers"][number]): import("react").ReactNode {
  return (
    <DataTable
      maxHeight="480px"
      columns={[
        { id: "po", header: poimportText("poimport.poNumber"), cell: (item) => item.poNumber },
        {
          id: "item",
          header: poimportText("poimport.itemName"),
          cell: (item) => item.itemName || item.barcode || poimportText("poimport.unmatchedItem"),
        },
        {
          id: "quantity",
          header: poimportText("poimport.quantity"),
          align: "end",
          cell: (item) => formatQuantity(Number(item.quantity)),
          total: (rows) => formatQuantity(sumRows(rows, (item) => item.quantity)),
        },
        { id: "rate", header: poimportText("poimport.rate"), align: "end", cell: (item) => currency(item.rate) },
        {
          id: "total",
          header: poimportText("poimport.lineTotal"),
          align: "end",
          className: "font-medium",
          cell: (item) => currency(item.lineTotal),
          total: (rows) => currency(sumRows(rows, (item) => item.lineTotal)),
        },
      ]}
      rows={container.items ?? []}
      rowKey={(_item, itemIdx) => itemIdx}
    />
  );
}

type ImportState = ReturnType<typeof usePropertiesIntercompanyPOImportState>;
export function ImportOutcomeCard({
  outcome,
  copy,
  setup,
  navigate,
}: Pick<ImportState, "copy" | "setup" | "navigate"> & { outcome: NonNullable<ImportState["outcome"]> }) {
  return (
    <Card data-testid="intercompany-po-import-result">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PackageCheck className="h-5 w-5" /> {copy.posted}
        </CardTitle>
        <CardDescription>
          {copy.batch}: {outcome.batchId} · {copy.linked}: {outcome.containerCount} ·{" "}
          {currency(outcome.totalIntercompanyCost)}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm" data-testid="imported-stock-item-count">
          {copy.importedStockCount}: <strong>{outcome.createdDestinationStockItems ?? 0}</strong>
        </p>
        <DataTable
          columns={[
            { id: "container", header: copy.container, cell: (row) => row.containerNumber },
            {
              id: "destination",
              header: copy.destination,
              cell: (row) =>
                setup?.destinations.find((company) => company.id === row.destinationCompanyId)?.name ??
                row.destinationCompanyId,
            },
            { id: "po", header: copy.destinationPo, cell: (row) => row.destinationPoId },
            { id: "landed", header: copy.landed, cell: (row) => currency(row.landedTotal) },
          ]}
          rows={outcome.containers}
          rowKey={(row) => row.containerNumber}
        />
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => navigate("/properties/containers")}>{copy.openContainers}</Button>
          <Button variant="outline" onClick={() => navigate("/properties/tracking")}>
            {copy.openTracking}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
