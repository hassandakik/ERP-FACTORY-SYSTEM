// Extracted from ./CreateMixBatchDialog.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { getErrorDetails } from "@shared/errorUtils";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { formatNumber } from "@/lib/formatNumber";
import { ToastAction } from "@/components/ui/toast";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import type { FactoryMixBatch } from "@shared/schema";
import { selectMixBatchTarget } from "@/pages/factory/production-raw-stock/mixBatchCategoryTargets";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { mixBatchTargetTranslation } from "@/i18n/mixBatchCategoryTargetTranslations";
import {
  getSupplierRate,
  type CreateMixBatchDialogProps,
  type DialogMode,
  type SourceSelection,
  type SourceType,
  type SupplierRawStock,
} from "./CreateMixBatchDialogTypes";
import { buildCreateMixBatchDialogSourceHandlers } from "./useCreateMixBatchDialogStateSourceHandlers";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { mixbatchesCatalog, mixbatchesText } from "@/i18n/catalog/mixbatches";
import { doneToast, errorToast } from "@/lib/errorToast";
const addedToBatchToast = (sources: ReadonlyArray<{ weightKg: number }>, batchCode: string) => {
  const kg = formatNumber(sources.reduce((total, source) => total + source.weightKg, 0));
  return doneToast(
    mixbatchesText("mixbatches.addedToBatch"),
    mixbatchesText("mixbatches.kgAddedTo", { kg, batchCode })
  );
};

export function useCreateMixBatchDialogState({ open, onOpenChange, onCreated }: CreateMixBatchDialogProps) {
  const { t } = useModuleTranslation(mixbatchesCatalog);
  const { toast } = useToast();
  const { language } = useApplicationLanguage();
  const tierText = (key: Parameters<typeof mixBatchTargetTranslation>[0], values?: Record<string, string | number>) =>
    mixBatchTargetTranslation(key, language, values);
  const [mode, setMode] = useState<DialogMode>("new");
  const recordChanges = useExistingRecordChangeAccess();
  const canCreateBatch = recordChanges.canCreate("POST", API.factory.mixBatches.path);
  // Topping up and undoing change an existing batch, which read-only roles never do.
  const canSubmitMode = mode === "topup" ? recordChanges.allowed : canCreateBatch;
  const [targetBatchId, setTargetBatchId] = useState<string>("");
  const [selectedSources, setSelectedSources] = useState<SourceSelection[]>([]);
  const [addSourceType, setAddSourceType] = useState<SourceType>("supplier");
  const [selectedSourceId, setSelectedSourceId] = useState<string>("");
  const [weightInput, setWeightInput] = useState<string>("");
  const [batchName, setBatchName] = useState("");
  const [notes, setNotes] = useState("");
  const [batchDate, setBatchDate] = useState<string>(toIsoLocalDate(new Date()));

  const { data: supplierStock } = useQuery<SupplierRawStock[]>({
    queryKey: [API.factory.rawStock.path],
    enabled: open,
  });

  const { data: existingBatches } = useQuery<FactoryMixBatch[]>({
    queryKey: [API.factory.mixBatches.path],
    enabled: open,
  });

  // A supplier with an established USD cost may be used while its stock is
  // temporarily negative: the next same-supplier offload nets the shortage.
  // Do not hide suppliers merely because remainingKg is zero or negative.
  const availableSuppliers = supplierStock?.filter(
    (s) =>
      s.supplierId !== null &&
      getSupplierRate(s) > 0 &&
      !selectedSources.some((sel) => sel.type === "supplier" && sel.sourceId === s.supplierId)
  );

  const availableBatchesForSource = existingBatches?.filter((b) => {
    const remaining = parseFloat(b.totalWeightKg) - parseFloat(b.usedKg);
    return (
      remaining > 0.001 &&
      (b.status === "ACTIVE" || b.status === "OPEN" || b.status === "CARRY_FORWARD") &&
      !selectedSources.some((sel) => sel.type === "batch" && sel.sourceId === b.id)
    );
  });

  const activeBatchesForTopup =
    existingBatches?.filter((b) => {
      return b.status === "ACTIVE" || b.status === "OPEN" || b.status === "CARRY_FORWARD";
    }) ?? [];

  const createMutation = useSaveAction({
    mutationFn: async () => {
      // Never send costPerKg for supplier sources — the server always uses the
      // supplier's locked rate; any client-supplied cost is ignored server-side.
      const supplierSources = selectedSources
        .filter((s) => s.type === "supplier")
        .map((s) => ({
          supplierId: s.sourceId,
          weightKg: s.weightKg.toString(),
        }));

      const batchSources = selectedSources
        .filter((s) => s.type === "batch")
        .map((s) => ({
          sourceBatchId: s.sourceId,
          weightKg: s.weightKg.toString(),
        }));

      const response = await fetch(API.factory.mixBatches.path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: batchName || undefined,
          notes: notes || undefined,
          batchDate: batchDate || undefined,
          supplierSources: supplierSources.length > 0 ? supplierSources : undefined,
          batchSources: batchSources.length > 0 ? batchSources : undefined,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || t("mixbatches.failedToCreateBatch"));
      }

      return await response.json();
    },
    onSaved: (result: FactoryMixBatch) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      onCreated?.(result);
      handleClose();
      const batchId = result.id;
      const batchCode = result.batchCode || `#${batchId}`;
      toast({
        title: t("mixbatches.batchCreated"),
        description: t("mixbatches.createdSuccessfully", { batchCode }),
        action: recordChanges.allowed ? (
          <ToastAction
            altText={t("mixbatches.undo")}
            onClick={voidAsync(async () => {
              try {
                const res = await fetch(`/api/factory/mix-batches/${batchId}`, { method: "DELETE" });
                if (!res.ok) throw new Error((await res.json()).message);
                void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
                void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
                toast({ title: t("mixbatches.undone"), description: t("mixbatches.hasBeenReversed", { batchCode }) });
              } catch (e) {
                toast(errorToast(t("mixbatches.undoFailed"), getErrorDetails(e).message));
              }
            })}
          >
            {t("mixbatches.undo")}
          </ToastAction>
        ) : undefined,
      });
    },
    errorTitle: t("mixbatches.saveFailed"),
  });

  const topUpMutation = useSaveAction({
    mutationFn: async () => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      if (!targetBatchId) throw new Error(t("mixbatches.pleaseSelectABatch"));

      // Never send costPerKg for supplier sources — the server always uses the
      // supplier's locked rate; any client-supplied cost is ignored server-side.
      const supplierSources = selectedSources
        .filter((s) => s.type === "supplier")
        .map((s) => ({
          supplierId: s.sourceId,
          weightKg: s.weightKg.toString(),
        }));

      const batchSources = selectedSources
        .filter((s) => s.type === "batch")
        .map((s) => ({
          sourceBatchId: s.sourceId,
          weightKg: s.weightKg.toString(),
        }));

      const response = await fetch(`/api/factory/mix-batches/${targetBatchId}/top-up`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          txDate: batchDate || undefined,
          supplierSources: supplierSources.length > 0 ? supplierSources : undefined,
          batchSources: batchSources.length > 0 ? batchSources : undefined,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || t("mixbatches.failedToAddTo"));
      }

      return await response.json();
    },
    onSaved: (result: FactoryMixBatch) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.rawStock.path] });
      handleClose();
      const batchCode = result.batchCode || `#${result.id}`;
      toast(addedToBatchToast(selectedSources, batchCode));
    },
    errorTitle: t("mixbatches.updateFailed"),
  });

  const { handleSourceIdChange, handleAddSource } = buildCreateMixBatchDialogSourceHandlers({
    addSourceType,
    existingBatches,
    selectedSourceId,
    setSelectedSourceId,
    setSelectedSources,
    setWeightInput,
    supplierStock,
    toast,
    weightInput,
  });

  const handleRemoveSource = (type: string, sourceId: number) => {
    setSelectedSources((prev) => prev.filter((s) => !(s.type === type && s.sourceId === sourceId)));
  };

  const handleClose = () => {
    onOpenChange(false);
    setMode("new");
    setTargetBatchId("");
    setSelectedSources([]);
    setSelectedSourceId("");
    setWeightInput("");
    setBatchName("");
    setNotes("");
    setBatchDate(toIsoLocalDate(new Date()));
    setAddSourceType("supplier");
  };

  const totalWeight = selectedSources.reduce((sum, s) => sum + s.weightKg, 0);
  const totalCost = selectedSources.reduce((sum, s) => sum + s.totalCost, 0);
  const blendedCostPerKg = totalWeight > 0 ? totalCost / totalWeight : 0;
  const automaticTargetTons = selectMixBatchTarget(totalWeight);
  const hasAnySources = selectedSources.length > 0;
  const isPending = createMutation.isPending || topUpMutation.isPending;
  return {
    activeBatchesForTopup,
    addSourceType,
    automaticTargetTons,
    availableBatchesForSource,
    availableSuppliers,
    batchDate,
    batchName,
    blendedCostPerKg,
    canSubmitMode,
    createMutation,
    handleAddSource,
    handleClose,
    handleRemoveSource,
    handleSourceIdChange,
    hasAnySources,
    isPending,
    mode,
    notes,
    open,
    recordChanges,
    selectedSourceId,
    selectedSources,
    setAddSourceType,
    setBatchDate,
    setBatchName,
    setMode,
    setNotes,
    setSelectedSourceId,
    setTargetBatchId,
    setWeightInput,
    targetBatchId,
    tierText,
    topUpMutation,
    totalCost,
    totalWeight,
    weightInput,
  };
}
