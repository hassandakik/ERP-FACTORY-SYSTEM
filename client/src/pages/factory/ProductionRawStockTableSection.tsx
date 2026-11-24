// Extracted from ./ProductionRawStock.tsx
import { RawStockTable, type RawStockRow } from "./production-raw-stock/RawStockTable";
import { type AddToBatchSource } from "./production-raw-stock/AddToBatchDialog";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function ProductionRawStockTableSection({
  rawStock,
  setAdjIsNewMaterial,
  setAdjustingRow,
  setAdjustDialogOpen,
  setDeductingRow,
  setDeductDialogOpen,
  setAddToBatchSource,
  setAddToBatchOpen,
}: {
  rawStock: RawStockRow[] | undefined;
  setAdjIsNewMaterial: Dispatch<SetStateAction<boolean>>;
  setAdjustingRow: Dispatch<SetStateAction<RawStockRow | null>>;
  setAdjustDialogOpen: Dispatch<SetStateAction<boolean>>;
  setDeductingRow: Dispatch<SetStateAction<RawStockRow | null>>;
  setDeductDialogOpen: Dispatch<SetStateAction<boolean>>;
  setAddToBatchSource: Dispatch<SetStateAction<AddToBatchSource | null>>;
  setAddToBatchOpen: Dispatch<SetStateAction<boolean>>;
}) {
  return (
    <section className="min-w-0 space-y-4">
      <RawStockTable
        rawStock={rawStock || []}
        onAdjust={(row) => {
          setAdjIsNewMaterial(false);
          setAdjustingRow(row);
          setAdjustDialogOpen(true);
        }}
        onDeduct={(row) => {
          setDeductingRow(row);
          setDeductDialogOpen(true);
        }}
        onAddToBatch={(row) => {
          if (row.supplierId === null) return;
          setAddToBatchSource({
            supplierId: row.supplierId,
            supplierName: row.supplierName,
            costPerKg: String(parseFloat(row.costPerKgUsd || row.costPerKg || "0")),
            remainingKg: row.freeKg || row.remainingKg || "0",
          });
          setAddToBatchOpen(true);
        }}
        onNewMaterial={() => {
          setAdjIsNewMaterial(true);
          setAdjustingRow(null);
          setAdjustDialogOpen(true);
        }}
      />
    </section>
  );
}
