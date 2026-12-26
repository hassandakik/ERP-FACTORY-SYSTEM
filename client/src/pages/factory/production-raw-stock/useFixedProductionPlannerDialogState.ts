import { useFixedPlannerReport } from "./useFixedPlannerReport";
// Extracted from ./FixedProductionPlannerDialog.tsx to keep that module under the source-size cap.
import { useEffect, useMemo, useState } from "react";
import { sumFixedProductionRows, toBaseInput } from "./fixedProductionPlannerCalculations";
import { type FixedProductionPlannerDialogProps } from "./FixedProductionPlannerDialogTypes";
import { useFixedProductionPlannerData } from "./useFixedProductionPlannerData";

export function useFixedProductionPlannerDialogState({
  open,
  onOpenChange,
  rawStock,
  rawStockLoading,
  rawStockError,
  suppliers,
  suppliersLoading,
  suppliersError,
}: FixedProductionPlannerDialogProps) {
  const planner = useFixedProductionPlannerData({
    open,
    rawStock,
    rawStockLoading,
    rawStockError,
    suppliers,
    suppliersLoading,
    suppliersError,
  });
  const {
    toast,
    recordChanges,
    tr,
    inputs,
    setInputs,
    hasEdits,
    setHasEdits,
    isManualRefreshing,
    setIsManualRefreshing,
    stockSnapshot,
    setStockSnapshot,
    supplierSnapshot,
    setSupplierSnapshot,
    planQuery,
    otwQuery,
    categoryQuery,
    planCategories,
    currentSuppliers,
    saveMutation,
    unlockMutation,
    rows,
  } = planner;
  const totals = useMemo(() => sumFixedProductionRows(rows), [rows]);

  const [edits, setEdits] = useState<Record<string, { tons: number; raw: string }>>({});
  useEffect(() => {
    if (!open || !hasEdits) setEdits({});
  }, [open, hasEdits]);

  function editAllocation(id: string, tons: number, raw: string) {
    const base = toBaseInput(raw, tons);
    setInputs((prev) => ({ ...prev, [id]: base }));
    setEdits((prev) => ({ ...prev, [id]: { tons, raw } }));
    setHasEdits(true);
  }

  const report = useFixedPlannerReport(planner);

  // Ignore background query errors after the original values have been
  // captured. Only the explicit Refresh button may replace these snapshots.
  const snapshotError = (stockSnapshot === null && rawStockError) || (supplierSnapshot === null && suppliersError);
  const locked = planQuery.data?.locked ?? false;
  const ready = plannerReady({ planQuery, otwQuery, categoryQuery, stockSnapshot, supplierSnapshot }, snapshotError);
  const pending = saveMutation.isPending || unlockMutation.isPending || report.whatsappMutation.isPending;

  const saveAndLock = () => {
    if (locked || pending || !ready) return;
    // Keep saved allocations for currently hidden zero-balance suppliers.
    // When their stock returns the saved setting reappears; don't send IDs
    // belonging to removed suppliers to the backend.
    const supplierIds = new Set(currentSuppliers.map((supplier) => String(supplier.id)));
    const categoryIds = new Set(planCategories.map((category) => `cat:${category.id}`));
    categoryIds.add("cat:uncategorized");
    const allocations: Record<string, number> = Object.fromEntries(
      Object.entries(planQuery.data?.allocations20t ?? {}).filter(
        ([key]) => supplierIds.has(key) || categoryIds.has(key)
      )
    );
    for (const row of rows) {
      const raw = inputs[row.id]?.trim() ?? "";
      const quantity = raw === "" ? 0 : Number(raw);
      if (!validAllocation(raw, edits[row.id]?.raw, quantity)) {
        toast({
          title: tr("invalidQuantity"),
          description: tr("invalidQuantityInfo", { name: row.name }),
          variant: "destructive",
        });
        return;
      }
      allocations[row.id] = quantity;
    }
    saveMutation.mutate(allocations);
  };
  return {
    ...report,
    categoryQuery,
    edits,
    editAllocation,
    hasEdits,
    inputs,
    isManualRefreshing,
    locked,
    onOpenChange,
    open,
    otwQuery,
    pending,
    planQuery,
    ready,
    recordChanges,
    rows,
    saveAndLock,
    saveMutation,
    setHasEdits,
    setInputs,
    setIsManualRefreshing,
    setStockSnapshot,
    setSupplierSnapshot,
    snapshotError,
    totals,
    tr,
    unlockMutation,
  };
}

function plannerReady(
  {
    planQuery,
    otwQuery,
    categoryQuery,
    stockSnapshot,
    supplierSnapshot,
  }: Pick<
    ReturnType<typeof useFixedProductionPlannerData>,
    "planQuery" | "otwQuery" | "categoryQuery" | "stockSnapshot" | "supplierSnapshot"
  >,
  snapshotError: boolean
) {
  return (
    !!planQuery.data &&
    !!otwQuery.data &&
    !!categoryQuery.data &&
    stockSnapshot !== null &&
    supplierSnapshot !== null &&
    !planQuery.isFetching &&
    !otwQuery.isFetching &&
    !categoryQuery.isFetching &&
    !snapshotError
  );
}

function validAllocation(raw: string, edited: string | undefined, quantity: number) {
  const decimal = /^\d+(?:\.\d{1,3})?$/;
  return (
    decimal.test(edited || "0") &&
    Number.isFinite(quantity) &&
    quantity >= 0 &&
    Number.isSafeInteger(Math.trunc(quantity)) &&
    decimal.test(raw || "0")
  );
}
