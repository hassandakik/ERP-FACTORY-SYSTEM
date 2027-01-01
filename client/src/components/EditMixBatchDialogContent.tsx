// Extracted from ./EditMixBatchDialog.tsx
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Badge } from "@/components/ui/badge";
import { useEditMixBatchDialogState } from "./useEditMixBatchDialogState";
import { ViewUsd } from "@/components/ViewUsd";
import { EditMixBatchSourceRate } from "./EditMixBatchSourceRateCell";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesText, mixbatchesCatalog } from "@/i18n/catalog/mixbatches";
import { DataTable } from "@/components/ui/data-table";

type SelectedSource = ReturnType<typeof useEditMixBatchDialogState>["selectedSources"][number];

type SourcesTableProps = Pick<
  ReturnType<typeof useEditMixBatchDialogState>,
  | "handleRemoveSource"
  | "handleUpdateSourceWeight"
  | "historicalSourcesLocked"
  | "originalSupplierRates"
  | "selectedSources"
>;

const WEIGHT_FIELD = {
  step: "0.001",
  min: "0.001",
  get "aria-label"() {
    return mixbatchesText("mixbatches.weightKg");
  },
} as const;

export function EditMixBatchDialogContent({
  handleRemoveSource,
  handleUpdateSourceWeight,
  historicalSourcesLocked,
  originalSupplierRates,
  selectedSources,
}: SourcesTableProps) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
    <DataTable
      wrapperClassName="border rounded-md"
      rows={selectedSources}
      rowKey={(sel) => `${sel.type}-${sel.sourceId}`}
      columns={[
        {
          id: "type",
          header: t("mixbatches.type"),
          cell: (sel) => <SourceTypeBadge sel={sel} />,
        },
        {
          id: "source",
          header: t("mixbatches.source"),
          phone: "title",
          className: "font-medium",
          cell: (sel) => sel.label,
        },
        {
          id: "weight",
          header: t("mixbatches.weightKg"),
          align: "end",
          cell: (sel) => (
            <SourceWeightInput
              handleUpdateSourceWeight={handleUpdateSourceWeight}
              historicalSourcesLocked={historicalSourcesLocked}
              sel={sel}
            />
          ),
        },
        {
          id: "rate",
          header: t("mixbatches.currentCostKg"),
          align: "end",
          cell: (sel) => (
            <EditMixBatchSourceRate
              sel={sel}
              historicalSourcesLocked={historicalSourcesLocked}
              originalSupplierRates={originalSupplierRates}
            />
          ),
        },
        {
          id: "cost",
          header: t("mixbatches.estimatedCost"),
          align: "end",
          className: "font-mono text-sm",
          cell: (sel) => <ViewUsd value={sel.totalCost} precision={[0, 4]} />,
        },
        {
          id: "actions",
          header: "",
          label: t("mixbatches.actions"),
          width: "3rem",
          phone: "actions",
          cell: (sel) => (
            <RemoveSourceButton
              handleRemoveSource={handleRemoveSource}
              historicalSourcesLocked={historicalSourcesLocked}
              sel={sel}
            />
          ),
        },
      ]}
    />
  );
}

/** The weight taken from one source. */
function SourceWeightInput({
  handleUpdateSourceWeight,
  historicalSourcesLocked,
  sel,
}: Pick<ReturnType<typeof useEditMixBatchDialogState>, "handleUpdateSourceWeight" | "historicalSourcesLocked"> & {
  sel: SelectedSource;
}) {
  return (
    <NumericInput
      className="h-7 w-28 text-end font-mono text-xs ms-auto"
      value={sel.weightKg}
      {...WEIGHT_FIELD}
      onChange={(e) => handleUpdateSourceWeight(sel.type, sel.sourceId, e.target.value)}
      disabled={historicalSourcesLocked}
      data-testid={`input-weight-${sel.type}-${sel.sourceId}`}
    />
  );
}

/** Takes a source out of the batch. */
function RemoveSourceButton({
  handleRemoveSource,
  historicalSourcesLocked,
  sel,
}: Pick<ReturnType<typeof useEditMixBatchDialogState>, "handleRemoveSource" | "historicalSourcesLocked"> & {
  sel: SelectedSource;
}) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
    <Button
      aria-label={t("mixbatches.remove")}
      type="button"
      variant="ghost"
      size="icon"
      onClick={() => handleRemoveSource(sel.type, sel.sourceId)}
      disabled={historicalSourcesLocked}
      data-testid={`button-remove-${sel.type}-${sel.sourceId}`}
    >
      <Trash2 className="h-4 w-4" />
    </Button>
  );
}

function SourceTypeBadge({ sel }: { sel: SelectedSource }) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
    <Badge variant={sel.type === "batch" ? "secondary" : "outline"}>
      {sel.type === "batch" ? t("mixbatches.batch") : t("mixbatches.supplier")}
    </Badge>
  );
}
