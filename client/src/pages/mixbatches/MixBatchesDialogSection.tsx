// Extracted from ./MixBatches.tsx to keep that module under the source-size cap.
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/formatNumber";
import { useMixBatchesState } from "./useMixBatchesState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog } from "@/i18n/catalog/mixbatches";

export function MixBatchesDialogSection({
  activeBatchesWithStock,
  assignDialogOpen,
  assignMutation,
  availableKg,
  overLimit,
  selectedBaleIds,
  selectedKg,
  setAssignDialogOpen,
  setSelectedBaleIds,
  setSourceBatchId,
  sourceBatch,
  sourceBatchId,
  unlinkedBales,
}: Pick<
  ReturnType<typeof useMixBatchesState>,
  | "activeBatchesWithStock"
  | "assignDialogOpen"
  | "assignMutation"
  | "availableKg"
  | "overLimit"
  | "selectedBaleIds"
  | "selectedKg"
  | "setAssignDialogOpen"
  | "setSelectedBaleIds"
  | "setSourceBatchId"
  | "sourceBatch"
  | "sourceBatchId"
  | "unlinkedBales"
>) {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
  return (
    <Dialog
      open={assignDialogOpen}
      onOpenChange={(open) => {
        setAssignDialogOpen(open);
        if (!open) {
          setSourceBatchId("");
          setSelectedBaleIds(new Set());
        }
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("mixbatches.assignRawStockBales")}</DialogTitle>
          <DialogDescription>{t("mixbatches.chooseWhichBatchRaw")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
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
            {sourceBatch && (
              <p className="text-xs text-muted-foreground">
                {tNode("mixbatches.availableCostKg", {
                  span: (
                    <span className="font-mono font-medium text-foreground">
                      {tNode("mixbatches.kgTitle", { availableKg: formatNumber(availableKg) })}
                    </span>
                  ),
                  costPerKg: (
                    <span className="font-mono font-medium text-foreground">
                      ${parseFloat(sourceBatch.costPerKg || "0").toFixed(4)}
                    </span>
                  ),
                })}
              </p>
            )}
          </div>

          {sourceBatchId && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">{t("mixbatches.step2SelectBales")}</p>
                {unlinkedBales && unlinkedBales.length > 0 && (
                  <span className="text-xs text-muted-foreground flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 px-1 text-xs"
                      onClick={() => setSelectedBaleIds(new Set(unlinkedBales.map((b) => b.id)))}
                    >
                      {t("mixbatches.all")}
                    </Button>
                    /
                    <Button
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

              {selectedBaleIds.size > 0 && (
                <p className={`text-xs ${overLimit ? "text-destructive font-medium" : "text-muted-foreground"}`}>
                  {tNode("mixbatches.balesKgSelectedKg", {
                    size: selectedBaleIds.size,
                    selectedKg: formatNumber(selectedKg),
                    value: formatNumber(availableKg - selectedKg),
                  })}
                </p>
              )}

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
                  <Table mobileLayout="cards">
                    <SelectTableHeader />
                    <TableBody>
                      {unlinkedBales.map((bale) => (
                        <TableRow
                          key={bale.id}
                          className="cursor-pointer"
                          onClick={() => setSelectedBaleIds((prev) => toggled(prev, bale.id))}
                          data-testid={`row-unlinked-bale-${bale.id}`}
                        >
                          <TableCell>
                            <input
                              type="checkbox"
                              checked={selectedBaleIds.has(bale.id)}
                              readOnly
                              aria-label={bale.baleCode}
                              className="cursor-pointer"
                            />
                          </TableCell>
                          <TableCell className="font-mono text-sm">{bale.baleCode}</TableCell>
                          <TableCell className="text-sm">{bale.productName || "—"}</TableCell>
                          <TableCell className="text-end font-mono text-sm">
                            {formatNumber(parseFloat(bale.weightKg || "0"))}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-xs">
                              {bale.status}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>

              {overLimit && (
                <div className="flex items-center gap-2 text-destructive text-sm">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {tNode("mixbatches.selectedBalesKg", {
                    selectedKg: formatNumber(selectedKg),
                    availableKg: formatNumber(availableKg),
                  })}
                </div>
              )}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={() => setAssignDialogOpen(false)} data-testid="button-cancel-assign">
              {t("mixbatches.cancel")}
            </Button>
            <AssignButton {...{ assignMutation, overLimit, selectedBaleIds, sourceBatchId }} />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SelectTableHeader() {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
    <TableHeader>
      <TableRow>
        <TableHead className="w-10">
          <span className="sr-only">{t("mixbatches.select")}</span>
        </TableHead>
        <TableHead>{t("mixbatches.baleCode")}</TableHead>
        <TableHead>{t("mixbatches.product")}</TableHead>
        <TableHead className="text-end">{t("mixbatches.weightKg")}</TableHead>
        <TableHead>{t("mixbatches.status")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function toggled(selected: Set<number>, id: number) {
  const next = new Set(selected);
  if (!next.delete(id)) next.add(id);
  return next;
}

function AssignButton({
  assignMutation,
  overLimit,
  selectedBaleIds,
  sourceBatchId,
}: Pick<ReturnType<typeof useMixBatchesState>, "assignMutation" | "overLimit" | "selectedBaleIds" | "sourceBatchId">) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
    <Button
      disabled={!sourceBatchId || selectedBaleIds.size === 0 || overLimit || assignMutation.isPending}
      data-testid="button-confirm-assign"
      onClick={() => assignMutation.mutate()}
    >
      {assignMutation.isPending
        ? t("mixbatches.assigning")
        : t("mixbatches.assignBales", {
            count: selectedBaleIds.size,
            value: String(selectedBaleIds.size > 0 ? selectedBaleIds.size : ""),
          })}
    </Button>
  );
}
