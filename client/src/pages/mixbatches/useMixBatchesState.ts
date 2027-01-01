// Extracted from ./MixBatches.tsx to keep that module under the source-size cap.
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useSaveAction } from "@/hooks/use-save-action";
import { useState } from "react";
import { lazyRetry as lazy } from "@/lib/lazyRetry";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useQuery } from "@tanstack/react-query";
import { exportFileName } from "@/lib/exportFile";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useToast } from "@/hooks/use-toast";
import type { FactoryMixBatch } from "@shared/schema";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { API } from "@/lib/api/endpoints";
import { mixbatchesText as text } from "@/i18n/catalog/mixbatches";
import { doneToast } from "@/lib/errorToast";

export const BatchDetail = lazy(() => import("../batch-detail/BatchDetail"));

interface UnlinkedBale {
  id: number;
  weightKg?: string;
  baleCode?: string;
  productName?: string;
  status?: string;
}

const balesAssignedToast = (balesUpdated: number) =>
  doneToast(text("mixbatches.updated"), text("mixbatches.baleSAssignedTo", { balesUpdated }));

const assignSchema = z.object({
  sourceBatchId: z.string(),
  selectedBaleIds: z.custom<Set<number>>(),
});

export function useMixBatchesState() {
  const { formatDisplayDate } = useDateFormat();
  const recordChanges = useExistingRecordChangeAccess();
  const canCreateBatch = recordChanges.canCreate("POST", API.factory.mixBatches.path);
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<string>("ACTIVE");
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const assignForm = useFormDialogForm(assignSchema, { sourceBatchId: "", selectedBaleIds: new Set<number>() });
  const [sourceBatchId, setSourceBatchId] = useFormDialogValue(assignForm, "sourceBatchId");
  const [selectedBaleIds, setSelectedBaleIds] = useFormDialogValue(assignForm, "selectedBaleIds");

  // Edit state
  const [editBatch, setEditBatch] = useState<FactoryMixBatch | null>(null);

  // Delete state
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [showAllBatches, setShowAllBatches] = useState(false);

  useEscapeBack(selectedBatchId !== null ? () => setSelectedBatchId(null) : null, { priority: "layer" });
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const {
    data: batches,
    isLoading,
    isError,
    refetch,
  } = useQuery<FactoryMixBatch[]>({
    queryKey: [API.factory.mixBatches.path],
  });

  const deleteBatch = deleteId ? (batches?.find((b) => b.id === deleteId) ?? null) : null;

  const { data: unlinkedBales } = useQuery<UnlinkedBale[]>({
    queryKey: ["/api/factory/bales/unlinked"],
    enabled: assignDialogOpen,
  });

  const sourceBatch = sourceBatchId ? batches?.find((b) => b.id === parseInt(sourceBatchId)) : null;

  const availableKg = sourceBatch
    ? parseFloat(sourceBatch.totalWeightKg || "0") - parseFloat(sourceBatch.usedKg || "0")
    : 0;

  const selectedKg =
    unlinkedBales
      ?.filter((b) => selectedBaleIds.has(b.id))
      .reduce((sum: number, b) => sum + parseFloat(b.weightKg || "0"), 0) ?? 0;

  const overLimit = selectedKg > availableKg + 0.001;

  const assignMutation = useSaveAction({
    mutationFn: async () => {
      const res = await modeApiRequest("POST", `/api/factory/mix-batches/${sourceBatchId}/assign-bales`, {
        baleIds: Array.from(selectedBaleIds),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || text("mixbatches.assignmentFailed"));
      }
      return res.json();
    },
    invalidate: [[API.factory.mixBatches.path], ["/api/factory/bales/unlinked"]],
    onSaved: (data) => {
      setAssignDialogOpen(false);
      setSourceBatchId("");
      setSelectedBaleIds(new Set());
      toast(balesAssignedToast(data.balesUpdated));
    },
    errorTitle: text("mixbatches.updateFailed"),
  });

  const deleteMutation = useSaveAction({
    mutationFn: async () => {
      const res = await modeApiRequest("DELETE", `/api/factory/mix-batches/${deleteId}`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || text("mixbatches.deleteFailed"));
      }
      return res.json();
    },
    invalidate: [[API.factory.mixBatches.path], ["/api/factory/bales/unlinked"]],
    onSaved: () => {
      setDeleteId(null);
      toast(doneToast(text("mixbatches.deleted"), text("mixbatches.batchDeletedBalesHave")));
    },
    errorTitle: text("mixbatches.deleteFailed"),
  });

  const filteredBatches = batches?.filter((batch) => {
    if (statusFilter === "all") return true;
    return batch.status === statusFilter;
  });

  const activeBatchesWithStock =
    batches?.filter((b) => {
      const remaining = parseFloat(b.totalWeightKg || "0") - parseFloat(b.usedKg || "0");
      return remaining > 0.001;
    }) ?? [];

  const handleExportReport = async () => {
    const XLSX = await import("@/lib/excelHelper");
    if (!batches || batches.length === 0) {
      toast({ title: text("mixbatches.noDataToExport") });
      return;
    }

    // Unique batch names (columns), sorted
    const batchNames = Array.from(new Set(batches.map((b) => (b.name || b.batchCode).toUpperCase()))).sort();

    // Unique dates, sorted
    const dates = Array.from(new Set(batches.filter((b) => b.batchDate).map((b) => b.batchDate as string))).sort();

    // Build date × name → kg map
    const matrix: Record<string, Record<string, number>> = {};
    for (const b of batches) {
      if (!b.batchDate) continue;
      const name = (b.name || b.batchCode).toUpperCase();
      const kg = parseFloat(b.totalWeightKg || "0");
      if (!matrix[b.batchDate]) matrix[b.batchDate] = {};
      matrix[b.batchDate][name] = (matrix[b.batchDate][name] || 0) + kg;
    }

    // Build row data
    const totals: Record<string, number> = {};
    const rows = dates.map((date) => {
      const row: Record<string, string | number> = { DATE: date };
      for (const name of batchNames) {
        const val = matrix[date]?.[name] || 0;
        row[name] = val > 0 ? val : "";
        totals[name] = (totals[name] || 0) + val;
      }
      return row;
    });

    // Total row
    const totalRow: Record<string, string | number> = { DATE: "TOTAL" };
    for (const name of batchNames) {
      totalRow[name] = totals[name] || "";
    }
    rows.push(totalRow);

    const ws = XLSX.utils.json_to_sheet(rows, { header: ["DATE", ...batchNames] });
    ws["!cols"] = [{ wch: 14 }, ...batchNames.map(() => ({ wch: 14 }))];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Mix Batches");
    await XLSX.writeFile(wb, exportFileName("mix batches", "xlsx"));
  };
  return {
    batches,
    refetch,
    isError,
    activeBatchesWithStock,
    assignDialogOpen,
    assignForm,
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
    selectedBatchId,
    selectedKg,
    setAssignDialogOpen,
    setCreateDialogOpen,
    setDeleteId,
    setEditBatch,
    setSelectedBatchId,
    setShowAllBatches,
    setStatusFilter,
    showAllBatches,
    sourceBatch,
    statusFilter,
    unlinkedBales,
  };
}
