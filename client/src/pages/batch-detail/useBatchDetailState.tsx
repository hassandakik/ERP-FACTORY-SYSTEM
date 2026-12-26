import { DataTable } from "@/components/ui/data-table";
import { saveErrorToast } from "@/lib/saveErrorToast";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
// Extracted from ./BatchDetail.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Scale } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatNumber } from "@/lib/formatNumber";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import type { FactoryMixBatch, FactoryMixBatchSource } from "@shared/schema";
import { formatUsd } from "@/lib/moneyDisplay";
import { apiGet } from "@/lib/api/request";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { batchDetailCatalog, batchDetailText } from "@/i18n/catalog/batch-detail";

interface BatchBaleRow {
  bale: {
    id: number;
    baleCode?: string;
    weightKg?: string;
    costPerKg?: string;
    category?: string;
    status: string;
    warehouseLocation?: string;
    createdAt?: string;
  };
  product?: { name?: string; articleCode?: string };
  location?: { name?: string };
}

export interface BatchDetailProps {
  batchId: number;
  onBack: () => void;
  onDeleted?: () => void;
}

export const costPerKgText = (value: number | string) => formatUsd(value, 4);

export function useBatchDetailState({ batchId, onBack, onDeleted }: BatchDetailProps) {
  const { t } = useModuleTranslation(batchDetailCatalog);
  const { formatDisplayDate } = useDateFormat();
  const { toast } = useToast();
  const modeApiRequest = getApiRequest(useAppMode());

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { data: batch, isLoading: batchLoading } = useQuery<FactoryMixBatch>({
    queryKey: [API.factory.mixBatches.path, batchId],
    queryFn: () => apiGet(`${API.factory.mixBatches.path}/${batchId}`),
  });

  const { data: balesData, isLoading: balesLoading } = useQuery<BatchBaleRow[]>({
    queryKey: [API.factory.bales.path, { mixBatchId: batchId }],
    queryFn: async () => loadBalesData(batchId),
  });

  const { data: sources, isLoading: sourcesLoading } = useQuery<FactoryMixBatchSource[]>({
    queryKey: [API.factory.mixBatches.path, batchId, "sources"],
    queryFn: async () => {
      const res = await fetch(`/api/factory/mix-batches/${batchId}/sources`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(t("batch-detail.failedToFetchSources"));
      return res.json();
    },
  });

  const editMutation = useMutation({
    mutationFn: async (values?: { name: string; notes: string }) => {
      const res = await modeApiRequest("PATCH", `/api/factory/mix-batches/${batchId}`, {
        name: values?.name ?? editName,
        notes: values?.notes ?? editNotes,
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || t("batch-detail.updateFailed"));
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path, batchId] });
      setEditOpen(false);
      toast({ title: t("batch-detail.saved"), description: t("batch-detail.batchUpdated") });
    },
    onError: saveErrorToast(toast, { title: t("batch-detail.updateFailed") }),
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const res = await modeApiRequest("DELETE", `/api/factory/mix-batches/${batchId}`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || t("batch-detail.deleteFailed"));
      }
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/bales/unlinked"] });
      toast({ title: t("batch-detail.deleted"), description: t("batch-detail.batchDeletedBales") });
      setDeleteOpen(false);
      (onDeleted || onBack)();
    },
    onError: saveErrorToast(toast, { title: t("batch-detail.deleteFailed") }),
  });

  const isLoading = batchLoading || balesLoading || sourcesLoading;
  return {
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
  };
}

async function loadBalesData(batchId: number) {
  const res = await fetch(`/api/factory/bales?mixBatchId=${batchId}`, {
    credentials: "include",
  });
  if (!res.ok) throw new Error(batchDetailText("batch-detail.failedToFetchBales"));
  return res.json();
}

export function BatchDetailCardSources({ sources }: Pick<ReturnType<typeof useBatchDetailState>, "sources">) {
  const { t } = useModuleTranslation(batchDetailCatalog);
  const displayAmount = useDisplayUsdFormatter();
  const costPerKgText = (value: number | string) => displayAmount(value, 4);
  return (
    <Card data-testid="card-sources">
      <CardHeader>
        <div className="flex items-center gap-3 flex-wrap">
          <Scale className="h-5 w-5 text-muted-foreground" />
          <CardTitle>{t("batch-detail.sources")}</CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        {(sources || []).length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <Scale className="h-10 w-10 mx-auto mb-2 opacity-30" />
            <p className="text-sm">{t("batch-detail.noSourcesRecorded")}</p>
          </div>
        ) : (
          <div className="border rounded-md overflow-auto">
            <DataTable
              rows={sources || []}
              rowKey={(source) => source.id}
              rowProps={(source) => ({ "data-testid": `row-source-${source.id}` })}
              columns={[
                {
                  id: "source",
                  header: t("batch-detail.source"),
                  className: "font-medium",
                  cell: (source) =>
                    source.containerId
                      ? t("batch-detail.container", { containerId: source.containerId })
                      : source.sourceBatchId
                        ? t("batch-detail.batchLabel", { sourceBatchId: source.sourceBatchId })
                        : "-",
                },
                {
                  id: "weightKg",
                  header: t("batch-detail.weightKg"),
                  align: "end",
                  className: "font-mono",
                  cell: (source) => formatNumber(parseFloat(source.weightKg)),
                },
                {
                  id: "costPerKg",
                  header: t("batch-detail.costPerKg"),
                  align: "end",
                  className: "font-mono text-muted-foreground",
                  cell: (source) => costPerKgText(parseFloat(source.costPerKg)),
                },
                {
                  id: "totalCost",
                  header: t("batch-detail.totalCost"),
                  align: "end",
                  className: "font-mono",
                  cell: (source) => displayAmount(source.totalCost, 2),
                },
              ]}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
