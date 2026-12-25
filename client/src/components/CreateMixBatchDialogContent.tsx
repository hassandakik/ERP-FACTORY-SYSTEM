// Extracted from ./CreateMixBatchDialog.tsx
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useCreateMixBatchDialogState } from "./useCreateMixBatchDialogState";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog, MixbatchesMessage } from "@/i18n/catalog/mixbatches";

const ACTIONS_HEADING = (
  <span className="sr-only">
    <MixbatchesMessage k="mixbatches.actions" />
  </span>
);

export function CreateMixBatchDialogContent({
  handleRemoveSource,
  selectedSources,
}: Pick<ReturnType<typeof useCreateMixBatchDialogState>, "handleRemoveSource" | "selectedSources">) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  const formatUsd = useDisplayUsdFormatter();
  return (
    <div className="border rounded-md">
      <Table mobileLayout="cards">
        <TableHeader>
          <TableRow>
            <TableHead>{t("mixbatches.type")}</TableHead>
            <TableHead>{t("mixbatches.source")}</TableHead>
            <TableHead className="text-end">{t("mixbatches.weightKg")}</TableHead>
            <TableHead className="text-end">Cost/kg</TableHead>
            <TableHead className="text-end">{t("mixbatches.totalCost")}</TableHead>
            <TableHead className="w-12">{ACTIONS_HEADING}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {selectedSources.map((selection) => (
            <TableRow key={`${selection.type}-${selection.sourceId}`}>
              <TableCell>
                <Badge variant={selection.type === "batch" ? "secondary" : "outline"}>
                  {selection.type === "batch" ? t("mixbatches.batch") : t("mixbatches.supplier")}
                </Badge>
              </TableCell>
              <TableCell className="font-medium">{selection.label}</TableCell>
              <TableCell className="text-end font-mono">
                {formatNumber(selection.weightKg, { minimumFractionDigits: 3, maximumFractionDigits: 3 })}
              </TableCell>
              <TableCell className="text-end font-mono">{formatUsd(selection.costPerKg, 4)}</TableCell>
              <TableCell className="text-end font-mono">{formatUsd(selection.totalCost, 0, 2)}</TableCell>
              <TableCell>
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
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
