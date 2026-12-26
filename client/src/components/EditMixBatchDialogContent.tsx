// Extracted from ./EditMixBatchDialog.tsx
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useEditMixBatchDialogState } from "./useEditMixBatchDialogState";
import { ViewUsd } from "@/components/ViewUsd";
import { EditMixBatchSourceRateCell } from "./EditMixBatchSourceRateCell";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesText, mixbatchesCatalog, MixbatchesMessage } from "@/i18n/catalog/mixbatches";

const ACTIONS_HEADING = (
  <span className="sr-only">
    <MixbatchesMessage k="mixbatches.actions" />
  </span>
);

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
}: Pick<
  ReturnType<typeof useEditMixBatchDialogState>,
  | "handleRemoveSource"
  | "handleUpdateSourceWeight"
  | "historicalSourcesLocked"
  | "originalSupplierRates"
  | "selectedSources"
>) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
    <div className="border rounded-md">
      <Table mobileLayout="cards">
        <TableHeader>
          <TableRow>
            <TableHead>{t("mixbatches.type")}</TableHead>
            <TableHead>{t("mixbatches.source")}</TableHead>
            <TableHead className="text-end">{t("mixbatches.weightKg")}</TableHead>
            <TableHead className="text-end">{t("mixbatches.currentCostKg")}</TableHead>
            <TableHead className="text-end">{t("mixbatches.estimatedCost")}</TableHead>
            <TableHead className="w-12">{ACTIONS_HEADING}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {selectedSources.map((sel) => (
            <TableRow key={`${sel.type}-${sel.sourceId}`}>
              <TableCell>
                <Badge variant={sel.type === "batch" ? "secondary" : "outline"}>
                  {sel.type === "batch" ? t("mixbatches.batch") : t("mixbatches.supplier")}
                </Badge>
              </TableCell>
              <TableCell className="font-medium">{sel.label}</TableCell>
              <TableCell className="text-end">
                <NumericInput
                  className="h-7 w-28 text-end font-mono text-xs ms-auto"
                  value={sel.weightKg}
                  {...WEIGHT_FIELD}
                  onChange={(e) => handleUpdateSourceWeight(sel.type, sel.sourceId, e.target.value)}
                  disabled={historicalSourcesLocked}
                  data-testid={`input-weight-${sel.type}-${sel.sourceId}`}
                />
              </TableCell>
              <EditMixBatchSourceRateCell
                sel={sel}
                historicalSourcesLocked={historicalSourcesLocked}
                originalSupplierRates={originalSupplierRates}
              />
              <TableCell className="text-end font-mono text-sm">
                <ViewUsd value={sel.totalCost} precision={[0, 4]} />
              </TableCell>
              <TableCell>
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
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
