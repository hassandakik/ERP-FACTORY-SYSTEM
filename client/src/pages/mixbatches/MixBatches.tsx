import { Suspense } from "react";
import { Plus, Package, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateMixBatchDialog } from "../../components/CreateMixBatchDialog";
import { EditMixBatchDialog } from "../../components/EditMixBatchDialog";
import { formatNumber } from "@/lib/formatNumber";
import { recordedMixBatchCost, summarizeRecordedMixBatches } from "@/lib/recordedMixBatchCost";
import { BatchDetail, useMixBatchesState } from "./useMixBatchesState";
import { MixBatchesDialogSection } from "./MixBatchesDialogSection";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { MixBatchesHeader } from "./MixBatchesHeader";
import { MixBatchesDeleteDialog } from "./MixBatchesDeleteDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog } from "@/i18n/catalog/mixbatches";

export default function MixBatches() {
  const { t, tNode } = useModuleTranslation(mixbatchesCatalog);
  const {
    batches,
    refetch,
    isError,
    activeBatchesWithStock,
    assignDialogOpen,
    assignMutation,
    availableKg,
    canCreateBatch,
    createDialogOpen,
    deleteBatch,
    deleteId,
    deleteMutation,
    editBatch,
    filteredBatches,
    formatDisplayDate,
    handleExportReport,
    isLoading,
    overLimit,
    recordChanges,
    selectedBaleIds,
    selectedBatchId,
    selectedKg,
    setAssignDialogOpen,
    setCreateDialogOpen,
    setDeleteId,
    setEditBatch,
    setSelectedBaleIds,
    setSelectedBatchId,
    setShowAllBatches,
    setSourceBatchId,
    setStatusFilter,
    showAllBatches,
    sourceBatch,
    sourceBatchId,
    statusFilter,
    unlinkedBales,
  } = useMixBatchesState();

  if (selectedBatchId !== null) {
    return (
      <Suspense
        fallback={
          <div className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-96 w-full" />
          </div>
        }
      >
        <BatchDetail
          batchId={selectedBatchId}
          onBack={() => setSelectedBatchId(null)}
          onDeleted={() => setSelectedBatchId(null)}
        />
      </Suspense>
    );
  }

  const renderButton = () =>
    canCreateBatch && (statusFilter === "all" || statusFilter === "ACTIVE") ? (
      <Button onClick={() => setCreateDialogOpen(true)}>
        <Plus className="h-4 w-4 me-2" />
        {t("mixbatches.createFirstBatch")}
      </Button>
    ) : undefined;
  const resolveDescription = () =>
    statusFilter === "all" || statusFilter === "ACTIVE"
      ? "Create your first mix batch to get started"
      : `No batches with status: ${statusFilter}`;
  return (
    <div className="w-full min-w-0 max-w-full p-6 space-y-6">
      <MixBatchesHeader
        handleExportReport={handleExportReport}
        recordChanges={recordChanges}
        setSourceBatchId={setSourceBatchId}
        setSelectedBaleIds={setSelectedBaleIds}
        setAssignDialogOpen={setAssignDialogOpen}
        canCreateBatch={canCreateBatch}
        setCreateDialogOpen={setCreateDialogOpen}
      />

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <CardTitle>{t("mixbatches.batchList")}</CardTitle>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-48" aria-label={t("mixbatches.status")} data-testid="select-status-filter">
                <SelectValue placeholder={t("mixbatches.filterStatus")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ACTIVE">{t("mixbatches.active")}</SelectItem>
                <SelectItem value="CLOSED">{t("mixbatches.closed")}</SelectItem>
                <SelectItem value="COMPLETED">{t("mixbatches.completed")}</SelectItem>
                <SelectItem value="all">{t("mixbatches.allBatches")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : isError && !batches ? (
            <ErrorState onAction={() => void refetch()} actionLabel="Try again" className="py-12" />
          ) : filteredBatches && filteredBatches.length > 0 ? (
            <div>
              <Table wrapperClassName="overflow-visible" mobileLayout="cards">
                <NameTableHeader />
                <TableBody>
                  {(() => {
                    const sorted = [...filteredBatches].sort((a, b) => {
                      const da = a.batchDate || a.createdAt || "";
                      const db = b.batchDate || b.createdAt || "";
                      return db > da ? 1 : db < da ? -1 : b.id - a.id;
                    });
                    return showAllBatches ? sorted : sorted.slice(0, 15);
                  })().map((batch) => {
                    const total = parseFloat(batch.totalWeightKg || "0");
                    return (
                      <TableRow
                        key={batch.id}
                        className="hover-elevate cursor-pointer"
                        onClick={() => setSelectedBatchId(batch.id)}
                        data-testid={`row-batch-${batch.id}`}
                      >
                        <TableCell className="font-medium" data-testid={`text-batch-name-${batch.id}`}>
                          {batch.name || batch.batchCode}
                        </TableCell>
                        <TableCell className="text-end font-mono">{formatNumber(total)}</TableCell>
                        <TableCell className="text-end font-mono">
                          ${recordedMixBatchCost(batch).costPerKg.toFixed(4)}
                        </TableCell>
                        <TableCell className="text-muted-foreground text-sm">
                          {formatDisplayDate(batch.batchDate || batch.createdAt)}
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          {recordChanges.allowed && (
                            <div className="flex items-center gap-1">
                              <Button
                                aria-label={t("mixbatches.edit")}
                                size="icon"
                                variant="ghost"
                                onClick={() => setEditBatch(batch)}
                                data-testid={`button-edit-batch-${batch.id}`}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button
                                aria-label={t("mixbatches.delete")}
                                size="icon"
                                variant="ghost"
                                onClick={() => setDeleteId(batch.id)}
                                data-testid={`button-delete-batch-${batch.id}`}
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
                {(() => {
                  const { totalWeightKg: summaryTotal, costPerKg: blendedCost } =
                    summarizeRecordedMixBatches(filteredBatches);
                  return (
                    <tfoot className="border-t-2 border-border bg-muted/40">
                      <tr>
                        <td className="px-4 py-3 text-sm font-semibold text-foreground">
                          {t("mixbatches.combinedTotal")}
                          <div className="text-xs text-muted-foreground font-normal">
                            {tNode("mixbatches.batches", { count: filteredBatches.length })}
                          </div>
                        </td>
                        <td
                          className="px-4 py-3 text-end font-mono font-semibold text-sm"
                          data-testid="text-summary-total-kg"
                        >
                          {formatNumber(summaryTotal)}
                        </td>
                        <td
                          className="px-4 py-3 text-end font-mono font-semibold text-sm"
                          data-testid="text-summary-blended-cost"
                        >
                          ${blendedCost.toFixed(4)}
                          <span className="text-xs text-muted-foreground font-normal">/kg</span>
                        </td>
                        <td colSpan={2} />
                      </tr>
                    </tfoot>
                  );
                })()}
              </Table>
              {filteredBatches.length > 15 && (
                <div className="flex justify-center py-3 border-t">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAllBatches((v) => !v)}
                    data-testid="button-toggle-show-all-batches"
                  >
                    {showAllBatches
                      ? t("mixbatches.showLess")
                      : t("mixbatches.showAllBatches", { count: String(filteredBatches.length) })}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <EmptyState
              icon={Package}
              title={t("mixbatches.noBatchesFound")}
              description={resolveDescription()}
              action={renderButton()}
              className="py-12"
            />
          )}
        </CardContent>
      </Card>
      <CreateMixBatchDialog open={createDialogOpen} onOpenChange={setCreateDialogOpen} />
      <EditMixBatchDialog
        batch={editBatch}
        open={!!editBatch}
        onOpenChange={(open) => {
          if (!open) setEditBatch(null);
        }}
      />

      {/* Delete Confirmation Dialog */}
      <MixBatchesDeleteDialog
        deleteId={deleteId}
        setDeleteId={setDeleteId}
        deleteBatch={deleteBatch}
        deleteMutation={deleteMutation}
      />

      {/* Assign to Bales Dialog */}
      <MixBatchesDialogSection
        activeBatchesWithStock={activeBatchesWithStock}
        assignDialogOpen={assignDialogOpen}
        assignMutation={assignMutation}
        availableKg={availableKg}
        overLimit={overLimit}
        selectedBaleIds={selectedBaleIds}
        selectedKg={selectedKg}
        setAssignDialogOpen={setAssignDialogOpen}
        setSelectedBaleIds={setSelectedBaleIds}
        setSourceBatchId={setSourceBatchId}
        sourceBatch={sourceBatch}
        sourceBatchId={sourceBatchId}
        unlinkedBales={unlinkedBales}
      />
    </div>
  );
}

function NameTableHeader() {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead>{t("mixbatches.name")}</TableHead>
        <TableHead className="text-end">{t("mixbatches.totalKg")}</TableHead>
        <TableHead className="text-end">Cost/kg</TableHead>
        <TableHead>{t("mixbatches.created")}</TableHead>
        <TableHead className="w-20">
          <span className="sr-only">{t("mixbatches.actions")}</span>
        </TableHead>
      </TableRow>
    </TableHeader>
  );
}
