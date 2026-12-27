import { ErrorText } from "@/components/error-help/ErrorText";
import { formatMoney, formatQuantity } from "@/lib/format";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/page-state";
import type { RecordedCostSummary } from "@/lib/recordedMixBatchCost";
import type { EditableMixBatch, StoredMixBatchSource } from "./editMixBatchSources";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog } from "@/i18n/catalog/mixbatches";
interface MixBatchRecordedDetailsDialogProps {
  batch: EditableMixBatch | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hideCosts: boolean;
  errorMessage?: string | null;
  currentSources: StoredMixBatchSource[] | undefined;
  sourcesLoading: boolean;
  sourcesError: unknown;
  recordedBatchCost: RecordedCostSummary;
}
/**
 * Read-only historical viewer: the saved source rows and recorded batch cost,
 * never today's supplier rates.
 */
/** A recorded cost keeps up to four decimals. */
const recordedCost = (value: number) => formatMoney(value, { currency: "USD", maximumFractionDigits: 4 });

export function MixBatchRecordedDetailsDialog({
  batch,
  open,
  onOpenChange,
  hideCosts,
  errorMessage,
  currentSources,
  sourcesLoading,
  sourcesError,
  recordedBatchCost,
}: MixBatchRecordedDetailsDialogProps) {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
  const renderTableHeader = () =>
    sourcesLoading ? (
      <div className="space-y-3 py-4">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    ) : !currentSources?.length ? (
      <EmptyState title={t("mixbatches.noRecordedSource")} className="py-4" />
    ) : (
      <RecordedSourcesTable currentSources={currentSources} hideCosts={hideCosts} />
    );
  const renderRecordedBlendedCost = () => (
    <div className={`grid gap-3 rounded-md bg-muted p-4 ${hideCosts ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-3"}`}>
      <div>
        <p className="text-sm text-muted-foreground">{t("mixbatches.totalWeight")}</p>
        <p className="text-lg font-semibold font-mono">
          {tNode("mixbatches.kgNote", { totalWeightKg: formatQuantity(parseFloat(batch?.totalWeightKg || "0"), 3) })}
        </p>
      </div>
      {!hideCosts && (
        <>
          <div>
            <p className="text-sm text-muted-foreground">{t("mixbatches.recordedTotalCostLabel")}</p>
            <p className="text-lg font-semibold font-mono">{recordedCost(parseFloat(batch?.totalCost || "0"))}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">{t("mixbatches.recordedBlendedCostKg")}</p>
            <p className="text-lg font-semibold font-mono" data-testid="text-recorded-blended-cost">
              {recordedCost(recordedBatchCost.costPerKg)}
            </p>
          </div>
        </>
      )}
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto" data-testid="mix-batch-details-dialog">
        <DialogHeader>
          <DialogTitle>
            {tNode("mixbatches.mixBatchDetails", { batchCode: batch?.batchCode || t("mixbatches.loading") })}
          </DialogTitle>
          <DialogDescription>{t("mixbatches.recordedHistoricalRaw")}</DialogDescription>
        </DialogHeader>
        {!batch && !errorMessage ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : errorMessage || sourcesError ? (
          <ErrorText role="alert" className="py-4 text-sm text-destructive">
            {errorMessage || t("mixbatches.unableLoadRecorded")}
          </ErrorText>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Badge variant="outline">{t("mixbatches.viewOnly")}</Badge>
              <span className="font-medium">{batch?.name || t("mixbatches.unnamedBatch")}</span>
              <span className="text-muted-foreground">{batch?.batchDate || t("mixbatches.noBatchDate")}</span>
            </div>
            {renderTableHeader()}
            {renderRecordedBlendedCost()}
            {batch?.notes && (
              <div className="space-y-1">
                <Label>{t("mixbatches.notes")}</Label>
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">{batch.notes}</p>
              </div>
            )}
            <div className="flex justify-end">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t("mixbatches.close")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RecordedSourcesTable({
  currentSources,
  hideCosts,
}: {
  currentSources: NonNullable<MixBatchRecordedDetailsDialogProps["currentSources"]>;
  hideCosts: MixBatchRecordedDetailsDialogProps["hideCosts"];
}) {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
  return (
    <DataTable
      rows={currentSources}
      rowKey={(source) => source.id}
      rowProps={(source) => ({ "data-testid": `mix-batch-source-${source.id}` })}
      wrapperClassName="rounded-md border"
      columns={[
        {
          id: "type",
          header: t("mixbatches.type"),
          cell: (source) => (
            <Badge variant={source.sourceBatchId ? "secondary" : "outline"}>
              {source.sourceBatchId ? t("mixbatches.batch") : t("mixbatches.supplier")}
            </Badge>
          ),
        },
        {
          id: "source",
          header: t("mixbatches.sourceContainer"),
          phone: "title",
          cell: (source) => (
            <>
              <div className="font-medium">
                {source.sourceBatchId
                  ? source.sourceBatchCode || t("mixbatches.batchText", { sourceBatchId: String(source.sourceBatchId) })
                  : source.supplierName ||
                    (source.supplierId
                      ? t("mixbatches.supplierLabel", { supplierId: String(source.supplierId) })
                      : t("mixbatches.rawMaterial"))}
              </div>
              {source.containerNumber && (
                <div className="text-xs text-muted-foreground">
                  {tNode("mixbatches.container", { containerNumber: source.containerNumber })}
                </div>
              )}
            </>
          ),
        },
        {
          id: "weight",
          header: t("mixbatches.weightKg"),
          numeric: true,
          className: "font-mono text-sm",
          cell: (source) => formatQuantity(parseFloat(source.weightKg) || 0, 3),
        },
        !hideCosts && {
          id: "costPerKg",
          header: t("mixbatches.costPerKg"),
          numeric: true,
          className: "font-mono text-sm",
          cell: (source) => recordedCost(parseFloat(source.costPerKg ?? "0") || 0),
        },
        !hideCosts && {
          id: "totalCost",
          header: t("mixbatches.totalCost"),
          numeric: true,
          className: "font-mono text-sm",
          cell: (source) => recordedCost(parseFloat(source.totalCost ?? "0") || 0),
        },
      ]}
    />
  );
}
