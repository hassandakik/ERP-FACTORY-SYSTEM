// Extracted from ./useCreateMixBatchDialogState.tsx
import type { Dispatch, SetStateAction } from "react";
import type { useToast } from "@/hooks/use-toast";
import { formatNumber } from "@/lib/formatNumber";
import type { FactoryMixBatch } from "@shared/schema";
import {
  getSupplierRate,
  type SourceSelection,
  type SourceType,
  type SupplierRawStock,
} from "./CreateMixBatchDialogTypes";

function supplierSourceSelection(stock: SupplierRawStock, supplierId: number, weight: number): SourceSelection {
  const available = parseFloat(stock.remainingKg);
  // Over-use allowed: no guard on weight > available

  // Preview the persisted supplier USD rate. Negative stock must not
  // create a zero-rate or client-supplied historical cost.
  const costPerKg = getSupplierRate(stock);
  return {
    type: "supplier",
    sourceId: supplierId,
    label: stock.supplierName,
    weightKg: weight,
    costPerKg,
    totalCost: weight * costPerKg,
    availableKg: available,
  };
}

export function buildCreateMixBatchDialogSourceHandlers({
  addSourceType,
  existingBatches,
  selectedSourceId,
  setSelectedSourceId,
  setSelectedSources,
  setWeightInput,
  supplierStock,
  toast,
  weightInput,
}: {
  addSourceType: SourceType;
  existingBatches: FactoryMixBatch[] | undefined;
  selectedSourceId: string;
  setSelectedSourceId: Dispatch<SetStateAction<string>>;
  setSelectedSources: Dispatch<SetStateAction<SourceSelection[]>>;
  setWeightInput: Dispatch<SetStateAction<string>>;
  supplierStock: SupplierRawStock[] | undefined;
  toast: ReturnType<typeof useToast>["toast"];
  weightInput: string;
}) {
  const handleSourceIdChange = (id: string) => {
    setSelectedSourceId(id);
    if (addSourceType === "supplier") {
      const stock = supplierStock?.find((s) => s.supplierId?.toString() === id);
      if (stock) {
        // Only prefill if remaining is positive; leave blank to let user enter their own for over-use
        const rem = parseFloat(stock.remainingKg);
        setWeightInput(rem > 0 ? stock.remainingKg : "");
      }
    } else {
      const batch = existingBatches?.find((b) => b.id.toString() === id);
      if (batch) {
        const remaining = parseFloat(batch.totalWeightKg) - parseFloat(batch.usedKg);
        setWeightInput(remaining > 0 ? remaining.toFixed(3) : "");
      }
    }
  };

  const handleAddSource = () => {
    if (!selectedSourceId || !weightInput) {
      toast({
        title: "Missing information",
        description: "Please select a source and enter weight",
        variant: "destructive",
      });
      return;
    }

    const weight = parseFloat(weightInput);
    if (isNaN(weight) || weight <= 0) {
      toast({
        title: "Invalid weight",
        description: "Please enter a valid weight greater than 0",
        variant: "destructive",
      });
      return;
    }

    if (addSourceType === "supplier") {
      const stock = supplierStock?.find((s) => s.supplierId?.toString() === selectedSourceId);
      if (!stock || !stock.supplierId) return;
      const selection = supplierSourceSelection(stock, stock.supplierId, weight);
      setSelectedSources((prev) => [...prev, selection]);
    } else {
      const batch = existingBatches?.find((b) => b.id.toString() === selectedSourceId);
      if (!batch) return;

      const available = parseFloat(batch.totalWeightKg) - parseFloat(batch.usedKg);
      if (weight > available + 0.001) {
        toast({
          title: "Exceeds available",
          description: `Only ${formatNumber(available)} kg available in this batch`,
          variant: "destructive",
        });
        return;
      }

      const costPerKg = parseFloat(batch.costPerKg);
      setSelectedSources((prev) => [
        ...prev,
        {
          type: "batch",
          sourceId: batch.id,
          label: batch.name || batch.batchCode,
          weightKg: weight,
          costPerKg,
          totalCost: weight * costPerKg,
          availableKg: available,
        },
      ]);
    }

    setSelectedSourceId("");
    setWeightInput("");
  };
  return { handleSourceIdChange, handleAddSource };
}
