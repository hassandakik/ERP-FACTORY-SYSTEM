// Extracted from ./useEditMixBatchDialogState.ts
import { defined } from "@shared/defined";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { useToast } from "@/hooks/use-toast";
import type { FactoryMixBatch } from "@shared/schema";
import {
  type EditMixBatchDialogProps,
  type SourceEditReview,
  type SourceSelection,
  type SourceType,
  type StoredMixBatchSource,
  type SupplierRawStock,
} from "./editMixBatchSources";

import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { mixbatchesText } from "@/i18n/catalog/mixbatches";

async function fetchMixBatchSources(batchId: number): Promise<StoredMixBatchSource[]> {
  const response = await fetch(`/api/factory/mix-batches/${batchId}/sources`, {
    credentials: "include",
  });
  if (!response.ok) throw new Error(mixbatchesText("mixbatches.unableToLoadMix"));
  return response.json();
}

export function useEditMixBatchFormState(
  readOnlyProp: Exclude<EditMixBatchDialogProps["readOnly"], undefined>,
  open: EditMixBatchDialogProps["open"],
  batch: EditMixBatchDialogProps["batch"]
) {
  const { toast } = useToast();
  // Read-only company roles always get the view-only form of this dialog.
  const recordChanges = useExistingRecordChangeAccess();
  const initiallyReadOnly =
    readOnlyProp || !recordChanges.allowed || (batch && "costVisible" in batch && batch.costVisible === false);
  const [selectedSources, setSelectedSources] = useState<SourceSelection[]>([]);
  const [addSourceType, setAddSourceType] = useState<SourceType>("supplier");
  const [selectedSourceId, setSelectedSourceId] = useState<string>("");
  const [weightInput, setWeightInput] = useState<string>("");
  const [batchName, setBatchName] = useState("");
  const [notes, setNotes] = useState("");
  const [batchDate, setBatchDate] = useState<string>("");
  const [initialized, setInitialized] = useState(false);
  const [sourceTouched, setSourceTouched] = useState(false);
  const [sourceEditReason, setSourceEditReason] = useState("");
  const [sourceReview, setSourceReview] = useState<SourceEditReview | null>(null);

  const { data: supplierStock } = useQuery<SupplierRawStock[]>({
    queryKey: [API.factory.rawStock.path],
    enabled: open && !initiallyReadOnly,
  });

  const { data: existingBatches } = useQuery<FactoryMixBatch[]>({
    queryKey: [API.factory.mixBatches.path],
    enabled: open && !initiallyReadOnly,
  });

  // Fetch current sources for this batch
  const {
    data: currentSources,
    isLoading: sourcesLoading,
    isError: sourcesError,
    isFetching: sourcesFetching,
  } = useQuery<StoredMixBatchSource[]>({
    queryKey: [API.factory.mixBatches.path, batch?.id, "sources", batch?.companyId],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: () => fetchMixBatchSources(defined(batch, "mix batch").id),
    enabled: open && !!batch,
  });

  const costsUnavailable =
    sourcesFetching || sourcesError || !currentSources || currentSources.some((source) => source.costVisible === false);
  const readOnly = Boolean(initiallyReadOnly || costsUnavailable);

  // Pre-load fields when batch + sources are ready
  useEffect(() => {
    if (readOnly || !open || !batch || !currentSources || !supplierStock || initialized) return;
    setBatchName(batch.name || "");
    setNotes(batch.notes || "");
    setBatchDate(batch.batchDate || toIsoLocalDate(new Date()));

    // Aggregate supplier sources by supplierId
    const supplierMap = new Map<
      number,
      { weightKg: number; costPerKg: number; totalCost: number; label: string; availableKg: number }
    >();
    const batchSourceList: SourceSelection[] = [];

    const isCompleted = () => batch.status === "COMPLETED" || batch.status === "CLOSED";
    for (const src of currentSources) {
      const completed = isCompleted();
      if (src.sourceBatchId) {
        addUpstreamSource(src, src.sourceBatchId, batchSourceList, existingBatches, completed);
      } else if (src.supplierId) {
        addSupplierSource(src, src.supplierId, supplierMap, supplierStock, completed);
      }
    }

    const supplierSources: SourceSelection[] = buildSupplierSources(supplierMap);

    setSelectedSources([...supplierSources, ...batchSourceList]);
    setInitialized(true);
  }, [open, batch, currentSources, supplierStock, existingBatches, initialized, readOnly]);

  // Reset when dialog closes
  useEffect(() => {
    if (!open) {
      setSelectedSources([]);
      setSelectedSourceId("");
      setWeightInput("");
      setBatchName("");
      setNotes("");
      setBatchDate("");
      setInitialized(false);
      setAddSourceType("supplier");
      setSourceTouched(false);
      setSourceEditReason("");
      setSourceReview(null);
    }
  }, [open]);
  const sourceSelection = {
    selectedSources,
    setSelectedSources,
    addSourceType,
    setAddSourceType,
    selectedSourceId,
    setSelectedSourceId,
  };
  return {
    toast,
    recordChanges,
    readOnly,
    ...sourceSelection,
    weightInput,
    setWeightInput,
    batchName,
    setBatchName,
    notes,
    setNotes,
    batchDate,
    setBatchDate,
    sourceTouched,
    setSourceTouched,
    sourceEditReason,
    setSourceEditReason,
    sourceReview,
    setSourceReview,
    supplierStock,
    existingBatches,
    currentSources,
    sourcesLoading,
    sourcesError,
    costsUnavailable,
  };
}

function buildSupplierSources(
  supplierMap: Map<
    number,
    { weightKg: number; costPerKg: number; totalCost: number; label: string; availableKg: number }
  >
): SourceSelection[] {
  return Array.from(supplierMap.entries()).map(([supplierId, val]) => ({
    type: "supplier",
    sourceId: supplierId,
    label: val.label,
    weightKg: val.weightKg,
    costPerKg: val.costPerKg,
    totalCost: val.totalCost,
    availableKg: val.availableKg,
  }));
}

function buildExistingCostPerKg(
  existing: { weightKg: number; costPerKg: number; totalCost: number; label: string; availableKg: number },
  isCompleted: boolean,
  currentRate: number
) {
  existing.costPerKg = isCompleted ? (existing.weightKg > 0 ? existing.totalCost / existing.weightKg : 0) : currentRate;
}

function addUpstreamSource(
  src: StoredMixBatchSource,
  sourceId: number,
  batchSourceList: SourceSelection[],
  existingBatches: FactoryMixBatch[] | undefined,
  completed: boolean
) {
  // A batch can have multiple records from the same upstream mix after
  // top-ups. Merge these so the reviewed payload has one ID per source.
  const srcBatch = existingBatches?.find((b) => b.id === sourceId);
  const remaining = srcBatch ? parseFloat(srcBatch.totalWeightKg) - parseFloat(srcBatch.usedKg) : 0;
  const weight = parseFloat(src.weightKg);
  const currentCost = completed
    ? parseFloat(src.costPerKg ?? "0")
    : srcBatch
      ? parseFloat(srcBatch.costPerKg || "0")
      : parseFloat(src.costPerKg ?? "0");
  const existing = batchSourceList.find((item) => item.sourceId === sourceId);
  if (existing) {
    existing.weightKg += weight;
    existing.totalCost = existing.weightKg * currentCost;
    existing.costPerKg = currentCost;
    existing.availableKg = remaining + existing.weightKg;
  } else {
    batchSourceList.push({
      type: "batch",
      sourceId: sourceId,
      label: src.sourceBatchCode || mixbatchesText("mixbatches.batch2", { sourceId }),
      weightKg: weight,
      costPerKg: currentCost,
      totalCost: weight * currentCost,
      availableKg: remaining + weight,
    });
  }
}

function addSupplierSource(
  src: StoredMixBatchSource,
  supplierId: number,
  supplierMap: Parameters<typeof buildSupplierSources>[0],
  supplierStock: SupplierRawStock[],
  isCompleted: boolean
) {
  // Supplier source (may span multiple containers — aggregate by supplierId).
  // Completed batches display their original source USD snapshots. Only
  // editable batches use the latest locked supplier rate as a preview.
  // Never silently present current supplier prices as saved batch values.
  const existing = supplierMap.get(supplierId);
  const stockRow = supplierStock.find((s) => s.supplierId === supplierId);
  // Available = current remaining + what was consumed (returns on edit)
  const currentRemaining = stockRow ? parseFloat(stockRow.remainingKg) : 0;
  const currentRate = stockRow ? supplierRate(stockRow) : 0;
  const srcWeight = parseFloat(src.weightKg);
  const savedUsd = Number(src.totalCost) || 0;
  if (existing) {
    existing.weightKg += srcWeight;
    existing.totalCost = isCompleted ? existing.totalCost + savedUsd : existing.weightKg * currentRate;
    buildExistingCostPerKg(existing, isCompleted, currentRate);
    existing.availableKg = currentRemaining + existing.weightKg;
  } else {
    supplierMap.set(supplierId, {
      weightKg: srcWeight,
      costPerKg: isCompleted && srcWeight > 0 ? savedUsd / srcWeight : currentRate,
      totalCost: isCompleted ? savedUsd : srcWeight * currentRate,
      label: src.supplierName || mixbatchesText("mixbatches.supplierNumber", { id: String(supplierId) }),
      availableKg: currentRemaining + srcWeight,
    });
  }
}

function supplierRate(stock: SupplierRawStock) {
  return parseFloat(stock.costPerKgUsd || stock.costPerKg || "0");
}
