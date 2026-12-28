// Extracted from ./CreateMixBatchDialog.tsx
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useCreateMixBatchDialogState } from "./useCreateMixBatchDialogState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog, MixbatchesMessage } from "@/i18n/catalog/mixbatches";
import { sumRows } from "@/lib/sumRows";

const ACTIONS_HEADING = (
  <span className="sr-only">
    <MixbatchesMessage k="mixbatches.actions" />
  </span>
);

type SelectedSource = ReturnType<typeof useCreateMixBatchDialogState>["selectedSources"][number];

const WEIGHT_COLUMN: DataTableColumn<SelectedSource> = {
  id: "weightKg",
  header: <MixbatchesMessage k="mixbatches.weightKg" />,
  align: "end",
  className: "font-mono",
  cell: (selection) => formatNumber(selection.weightKg, { minimumFractionDigits: 3, maximumFractionDigits: 3 }),
  total: (rows) =>
    formatNumber(
      sumRows(rows, (selection) => selection.weightKg),
      { minimumFractionDigits: 3, maximumFractionDigits: 3 }
    ),
};

export function CreateMixBatchDialogContent({
  handleRemoveSource,
  selectedSources,
}: Pick<ReturnType<typeof useCreateMixBatchDialogState>, "handleRemoveSource" | "selectedSources">) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  const formatUsd = useDisplayUsdFormatter();
  return (
    <div className="border rounded-md">
      <DataTable
        rows={selectedSources}
        rowKey={(selection) => `${selection.type}-${selection.sourceId}`}
        columns={[
          {
            id: "type",
            header: t("mixbatches.type"),
            cell: (selection) => (
              <Badge variant={selection.type === "batch" ? "secondary" : "outline"}>
                {selection.type === "batch" ? t("mixbatches.batch") : t("mixbatches.supplier")}
              </Badge>
            ),
          },
          {
            id: "source",
            header: t("mixbatches.source"),
            className: "font-medium",
            cell: (selection) => selection.label,
          },
          WEIGHT_COLUMN,
          {
            id: "costPerKg",
            header: t("mixbatches.costPerKg"),
            align: "end",
            className: "font-mono",
            cell: (selection) => formatUsd(selection.costPerKg, 4),
          },
          {
            id: "totalCost",
            header: t("mixbatches.totalCost"),
            align: "end",
            className: "font-mono",
            cell: (selection) => formatUsd(selection.totalCost, 0, 2),
            total: (rows) =>
              formatUsd(
                sumRows(rows, (selection) => selection.totalCost),
                0,
                2
              ),
          },
          {
            id: "remove",
            header: ACTIONS_HEADING,
            headerClassName: "w-12",
            cell: (selection) => (
              <Button
                aria-label={t("mixbatches.remove")}
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => handleRemoveSource(selection.type, selection.sourceId)}
                data-testid={`button-remove-${selection.type}-${selection.sourceId}`}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            ),
            phone: "actions",
          },
        ]}
      />
    </div>
  );
}
