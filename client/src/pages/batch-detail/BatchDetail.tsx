import { DataTable } from "@/components/ui/data-table";
import { ViewUsd, ViewUsdText } from "@/components/ViewUsd";
import { ArrowLeft, Package, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/ui/page-state";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/formatNumber";
import { recordedMixBatchCost } from "@/lib/recordedMixBatchCost";
import { BatchDetailCardSources, useBatchDetailState, type BatchDetailProps } from "./useBatchDetailState";
import { BatchDetailInfoCard } from "./BatchDetailInfoCard";
import { BatchDetailEditDialog } from "./BatchDetailEditDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { batchDetailCatalog } from "@/i18n/catalog/batch-detail";
import { type ClientErrorLike } from "@/lib/clientError";

import { type UseMutationResult } from "@tanstack/react-query";
import { type Dispatch, type SetStateAction } from "react";

export default function BatchDetail(props: BatchDetailProps) {
  const { t, tNode } = useModuleTranslation(batchDetailCatalog);
  const {
    balesData,
    batch,
    deleteMutation,
    deleteOpen,
    editMutation,
    editName,
    editNotes,
    editOpen,
    formatDisplayDate,
    isLoading,
    onBack,
    setDeleteOpen,
    setEditName,
    setEditNotes,
    setEditOpen,
    sources,
  } = useBatchDetailState(props);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-32" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!batch) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={onBack} data-testid="button-back">
          <ArrowLeft className="h-4 w-4 me-2 rtl:-scale-x-100" />
          {t("batch-detail.back")}
        </Button>
        <div className="text-center py-12 text-muted-foreground">
          <Package className="h-12 w-12 mx-auto mb-3 opacity-30" />
          <p className="text-sm">{t("batch-detail.batchNotFound")}</p>
        </div>
      </div>
    );
  }

  const totalWeight = parseFloat(batch.totalWeightKg || "0");
  const usedWeight = parseFloat(batch.usedKg || "0");
  const remainingWeight = totalWeight - usedWeight;
  const usagePercent = totalWeight > 0 ? Math.min((usedWeight / totalWeight) * 100, 100) : 0;
  const costPerKg = recordedMixBatchCost(batch).costPerKg;

  const bales = balesData || [];
  const totalBalesCount = bales.length;
  const totalBalesWeight = bales.reduce((sum: number, row) => sum + parseFloat(row.bale?.weightKg || "0"), 0);
  const avgCost =
    totalBalesCount > 0
      ? bales.reduce((sum: number, row) => sum + parseFloat(row.bale?.costPerKg || "0"), 0) / totalBalesCount
      : 0;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <Button variant="ghost" onClick={onBack} data-testid="button-back">
          <ArrowLeft className="h-4 w-4 me-2 rtl:-scale-x-100" />
          {t("batch-detail.back")}
        </Button>
        <div className="flex items-center gap-2">
          <Button
            aria-label={t("batch-detail.edit")}
            size="icon"
            variant="outline"
            onClick={() => {
              setEditName(batch.name || "");
              setEditNotes(batch.notes || "");
              setEditOpen(true);
            }}
            data-testid="button-edit-batch"
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            aria-label={t("batch-detail.delete")}
            size="icon"
            variant="outline"
            onClick={() => setDeleteOpen(true)}
            data-testid="button-delete-batch"
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      </div>

      <BatchDetailInfoCard
        batch={batch}
        formatDisplayDate={formatDisplayDate}
        totalWeight={totalWeight}
        usedWeight={usedWeight}
        remainingWeight={remainingWeight}
        costPerKg={costPerKg}
        usagePercent={usagePercent}
      />

      <BatchDetailCardSources sources={sources} />

      <Card data-testid="card-bales">
        <CardHeader>
          <div className="flex items-center gap-3 flex-wrap">
            <Package className="h-5 w-5 text-muted-foreground" />
            <CardTitle>{t("batch-detail.balesProduced")}</CardTitle>
            <Badge variant="secondary" data-testid="badge-bales-count">
              {tNode("batch-detail.bales", { totalBalesCount })}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          {bales.length === 0 ? (
            <EmptyState icon={Package} title={t("batch-detail.noBalesProducedBatch")} className="py-8" />
          ) : (
            <>
              <div className="border rounded-md overflow-auto">
                <DataTable
                  rows={bales}
                  rowKey={(row) => row.bale.id}
                  rowProps={(row) => ({ "data-testid": `row-bale-${row.bale.id}` })}
                  columns={[
                    {
                      id: "baleCode",
                      header: t("batch-detail.baleCode"),
                      className: "font-mono text-xs",
                      cell: (row) => row.bale.baleCode,
                    },
                    {
                      id: "productName",
                      header: t("batch-detail.productName"),
                      cell: (row) => row.product?.name || "-",
                    },
                    {
                      id: "articleCode",
                      header: t("batch-detail.articleCode"),
                      className: "text-xs text-muted-foreground",
                      cell: (row) => row.product?.articleCode || row.bale.category || "-",
                    },
                    {
                      id: "weightKg",
                      header: t("batch-detail.weightKg"),
                      align: "end",
                      className: "font-mono",
                      cell: (row) => formatNumber(parseFloat(row.bale.weightKg || "0")),
                    },
                    {
                      id: "costPerKg",
                      header: t("batch-detail.costPerKg"),
                      align: "end",
                      className: "font-mono text-muted-foreground",
                      cell: (row) => <ViewUsd value={parseFloat(row.bale.costPerKg || "0")} precision={4} />,
                    },
                    {
                      id: "status",
                      header: t("batch-detail.status"),
                      cell: (row) => (
                        <StatusBadge
                          status={row.bale.status}
                          label={row.bale.status.replace(/_/g, " ")}
                          showIcon={false}
                          data-testid={`badge-status-${row.bale.id}`}
                        />
                      ),
                    },
                    {
                      id: "location",
                      header: t("batch-detail.location"),
                      className: "text-xs text-muted-foreground",
                      cell: (row) => row.location?.name || row.bale.warehouseLocation || "-",
                    },
                    {
                      id: "date",
                      header: t("batch-detail.date"),
                      className: "text-xs text-muted-foreground",
                      cell: (row) => (row.bale.createdAt ? formatDisplayDate(row.bale.createdAt) : "-"),
                    },
                  ]}
                />
              </div>

              <BatchBalesSummary {...{ totalBalesCount, totalBalesWeight, avgCost }} />
            </>
          )}
        </CardContent>
      </Card>

      {/* Edit Dialog */}
      <BatchDetailEditDialog
        editOpen={editOpen}
        setEditOpen={setEditOpen}
        editName={editName}
        batch={batch}
        editNotes={editNotes}
        editMutation={editMutation}
      />

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("batch-detail.deleteBatch")}</DialogTitle>
            <DialogDescription>{t("batch-detail.permanentlyDelete")}</DialogDescription>
          </DialogHeader>
          <div className="p-3 rounded-md bg-muted text-sm space-y-1">
            <p>
              <span className="text-muted-foreground">{t("batch-detail.batch")}</span>{" "}
              <span className="font-medium">{batch.name || batch.batchCode}</span>
            </p>
            <p>
              <span className="text-muted-foreground">{t("batch-detail.balesLinked")}</span>{" "}
              <span className="font-mono">{totalBalesCount}</span>
            </p>
            <p>
              <span className="text-muted-foreground">{t("batch-detail.totalWeight")}</span>{" "}
              <span className="font-mono">{tNode("batch-detail.kg", { totalWeight: formatNumber(totalWeight) })}</span>
            </p>
          </div>
          <DeleteBatchActions setDeleteOpen={setDeleteOpen} deleteMutation={deleteMutation} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DeleteBatchActions({
  setDeleteOpen,
  deleteMutation,
}: {
  setDeleteOpen: Dispatch<SetStateAction<boolean>>;
  deleteMutation: UseMutationResult<unknown, ClientErrorLike, void, unknown>;
}) {
  const { t } = useModuleTranslation(batchDetailCatalog);
  return (
    <div className="flex justify-end gap-2">
      <Button variant="outline" onClick={() => setDeleteOpen(false)} data-testid="button-cancel-delete">
        {t("batch-detail.cancel")}
      </Button>
      <Button
        variant="destructive"
        onClick={() => deleteMutation.mutate()}
        disabled={deleteMutation.isPending}
        data-testid="button-confirm-delete"
      >
        {deleteMutation.isPending ? t("batch-detail.deleting") : t("batch-detail.deleteBatch")}
      </Button>
    </div>
  );
}

function BatchBalesSummary({
  totalBalesCount,
  totalBalesWeight,
  avgCost,
}: {
  totalBalesCount: number;
  totalBalesWeight: number;
  avgCost: number;
}) {
  const { t, tNode } = useModuleTranslation(batchDetailCatalog);
  return (
    <div
      className="flex items-center gap-6 flex-wrap mt-4 pt-4 border-t text-sm text-muted-foreground"
      data-testid="summary-footer"
    >
      <span>
        {tNode("batch-detail.totalBales", {
          totalBalesCount: <span className="font-mono font-medium text-foreground">{totalBalesCount}</span>,
        })}
      </span>
      <span>
        {tNode("batch-detail.totalWeightLabel", {
          span: (
            <span className="font-mono font-medium text-foreground">
              {tNode("batch-detail.kgLabel", { totalBalesWeight: formatNumber(totalBalesWeight) })}
            </span>
          ),
        })}
      </span>
      <span>
        {t("batch-detail.avgCostKg")}{" "}
        <ViewUsdText className="font-mono font-medium text-foreground" value={avgCost} precision={4} />
      </span>
    </div>
  );
}
