import { formatUsd } from "@/lib/moneyDisplay";
// Extracted from ./MixBatches.tsx to keep that module under the source-size cap.
import { useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { DataTable } from "@/components/ui/data-table";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/format";
import { useMixBatchesState } from "./useMixBatchesState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog } from "@/i18n/catalog/mixbatches";
import { sumRows } from "@/lib/sumRows";
import { FormDialog } from "@/components/form-dialog/FormDialog";

export function MixBatchesDialogSection({
  activeBatchesWithStock,
  assignDialogOpen,
  assignForm,
  assignMutation,
  availableKg,
  overLimit,
  selectedKg,
  setAssignDialogOpen,
  sourceBatch,
  unlinkedBales,
}: Pick<
  ReturnType<typeof useMixBatchesState>,
  | "activeBatchesWithStock"
  | "assignDialogOpen"
  | "assignForm"
  | "assignMutation"
  | "availableKg"
  | "overLimit"
  | "selectedKg"
  | "setAssignDialogOpen"
  | "sourceBatch"
  | "unlinkedBales"
>) {
  const [sourceBatchId, setSourceBatchId] = useFormDialogValue(assignForm, "sourceBatchId");
  const [selectedBaleIds, setSelectedBaleIds] = useFormDialogValue(assignForm, "selectedBaleIds");
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
  return (
    <FormDialog
      open={assignDialogOpen}
      onOpenChange={(open) => {
        setAssignDialogOpen(open);
        if (!open) {
          setSourceBatchId("");
          setSelectedBaleIds(new Set());
        }
      }}
      title={t("mixbatches.assignRawStockBales")}
      description={t("mixbatches.chooseWhichBatchRaw")}
      contentClassName="max-w-2xl"
      form={assignForm}
      resetValues={() => assignForm.getValues()}
      onSubmit={() => assignMutation.mutateAsync()}
      submit={{
        label: t("mixbatches.assignBales", {
          count: selectedBaleIds.size,
          value: String(selectedBaleIds.size > 0 ? selectedBaleIds.size : ""),
        }),
        pendingLabel: t("mixbatches.assigning"),
        disabled: !sourceBatchId || selectedBaleIds.size === 0 || overLimit,
        testId: "button-confirm-assign",
      }}
      cancel={{ label: t("mixbatches.cancel"), testId: "button-cancel-assign" }}
      pending={assignMutation.isPending}
      submitKey="none"
      confirmDiscard={false}
      otherErrors="caller"
    >
      <div className="space-y-1">
        <p className="text-sm font-medium">{t("mixbatches.step1SelectRaw")}</p>
        {activeBatchesWithStock.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("mixbatches.noBatchesRemaining")}</p>
        ) : (
          <Select
            value={sourceBatchId}
            onValueChange={(v) => {
              setSourceBatchId(v);
              setSelectedBaleIds(new Set());
            }}
          >
            <SelectTrigger aria-label={t("mixbatches.pickABatch")} data-testid="select-source-batch">
              <SelectValue placeholder={t("mixbatches.pickABatch")} />
            </SelectTrigger>
            <SelectContent>
              {activeBatchesWithStock.map((b) => {
                const rem = parseFloat(b.totalWeightKg || "0") - parseFloat(b.usedKg || "0");
                return (
                  <SelectItem key={b.id} value={String(b.id)}>
                    {tNode("mixbatches.kgLeft", { name: b.name || b.batchCode, rem: formatNumber(rem) })}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        )}
        <SourceBatchNote availableKg={availableKg} sourceBatch={sourceBatch} />
      </div>

      {sourceBatchId && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">{t("mixbatches.step2SelectBales")}</p>
            {unlinkedBales && unlinkedBales.length > 0 && (
              <span className="text-xs text-muted-foreground flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1 text-xs"
                  onClick={() => setSelectedBaleIds(new Set(unlinkedBales.map((b) => b.id)))}
                >
                  {t("mixbatches.all")}
                </Button>
                /
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1 text-xs"
                  onClick={() => setSelectedBaleIds(new Set())}
                >
                  {t("mixbatches.none")}
                </Button>
              </span>
            )}
          </div>

          <SelectionSummary
            availableKg={availableKg}
            overLimit={overLimit}
            selectedBaleIds={selectedBaleIds}
            selectedKg={selectedKg}
          />

          <div className="max-h-64 overflow-y-auto border rounded-md">
            {!unlinkedBales ? (
              <div className="p-4 space-y-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : unlinkedBales.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground text-sm">
                {t("mixbatches.noUnlinkedBalesFound")}
              </div>
            ) : (
              <UnlinkedBalesTable {...{ selectedBaleIds, setSelectedBaleIds }} bales={unlinkedBales} />
            )}
          </div>

          <OverLimitWarning availableKg={availableKg} overLimit={overLimit} selectedKg={selectedKg} />
        </div>
      )}
    </FormDialog>
  );
}

function toggled(selected: Set<number>, id: number) {
  const next = new Set(selected);
  if (!next.delete(id)) next.add(id);
  return next;
}

function UnlinkedBalesTable({
  bales,
  selectedBaleIds,
  setSelectedBaleIds,
}: {
  selectedBaleIds: Set<number>;
  setSelectedBaleIds: (next: (previous: Set<number>) => Set<number>) => void;
  bales: NonNullable<ReturnType<typeof useMixBatchesState>["unlinkedBales"]>;
}) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
    <DataTable
      rows={bales}
      rowKey={(bale) => bale.id}
      rowProps={(bale) => ({
        className: "cursor-pointer",
        "data-testid": `row-unlinked-bale-${bale.id}`,
      })}
      onRowClick={(bale) => setSelectedBaleIds((prev) => toggled(prev, bale.id))}
      columns={[
        {
          id: "select",
          header: <span className="sr-only">{t("mixbatches.select")}</span>,
          headerClassName: "w-10",
          cell: (bale) => (
            <input
              type="checkbox"
              checked={selectedBaleIds.has(bale.id)}
              readOnly
              aria-label={bale.baleCode}
              className="cursor-pointer"
            />
          ),
          phone: "actions",
        },
        {
          id: "baleCode",
          header: t("mixbatches.baleCode"),
          className: "font-mono text-sm",
          cell: (bale) => bale.baleCode,
        },
        {
          id: "product",
          header: t("mixbatches.product"),
          className: "text-sm",
          cell: (bale) => bale.productName || "—",
        },
        {
          id: "weightKg",
          header: t("mixbatches.weightKg"),
          align: "end",
          className: "font-mono text-sm",
          cell: (bale) => formatNumber(parseFloat(bale.weightKg || "0")),
          total: (rows) => formatNumber(sumRows(rows, (bale) => bale.weightKg)),
        },
        {
          id: "status",
          header: t("mixbatches.status"),
          cell: (bale) => (
            <Badge variant="outline" className="text-xs">
              {bale.status}
            </Badge>
          ),
        },
      ]}
    />
  );
}

function OverLimitWarning({
  availableKg,
  overLimit,
  selectedKg,
}: Pick<ReturnType<typeof useMixBatchesState>, "availableKg" | "overLimit" | "selectedKg">) {
  const { tNode } = useModuleTranslation(mixbatchesCatalog);
  if (!overLimit) return null;
  return (
    <div className="flex items-center gap-2 text-destructive text-sm">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      {tNode("mixbatches.selectedBalesKg", {
        selectedKg: formatNumber(selectedKg),
        availableKg: formatNumber(availableKg),
      })}
    </div>
  );
}

function SourceBatchNote({
  availableKg,
  sourceBatch,
}: Pick<ReturnType<typeof useMixBatchesState>, "availableKg" | "sourceBatch">) {
  const { tNode } = useModuleTranslation(mixbatchesCatalog);
  if (!sourceBatch) return null;
  return (
    <p className="text-xs text-muted-foreground">
      {tNode("mixbatches.availableCostKg", {
        span: (
          <span className="font-mono font-medium text-foreground">
            {tNode("mixbatches.kgTitle", { availableKg: formatNumber(availableKg) })}
          </span>
        ),
        costPerKg: (
          <span className="font-mono font-medium text-foreground">
            {formatUsd(parseFloat(sourceBatch.costPerKg || "0"), 4)}
          </span>
        ),
      })}
    </p>
  );
}

function SelectionSummary({
  availableKg,
  overLimit,
  selectedBaleIds,
  selectedKg,
}: Pick<ReturnType<typeof useMixBatchesState>, "availableKg" | "overLimit" | "selectedKg"> & {
  selectedBaleIds: Set<number>;
}) {
  const { tNode } = useModuleTranslation(mixbatchesCatalog);
  if (selectedBaleIds.size === 0) return null;
  return (
    <p className={`text-xs ${overLimit ? "text-destructive font-medium" : "text-muted-foreground"}`}>
      {tNode("mixbatches.balesKgSelectedKg", {
        size: selectedBaleIds.size,
        selectedKg: formatNumber(selectedKg),
        value: formatNumber(availableKg - selectedKg),
      })}
    </p>
  );
}
