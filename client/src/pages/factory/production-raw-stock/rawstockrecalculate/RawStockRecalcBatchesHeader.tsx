// Extracted from ./RawStockOperationsPanelSection.tsx
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ActionsTableHead } from "../../shared/ActionsTableHead";

export function RawStockRecalcBatchesHeader() {
  return (
    <TableHeader className="bg-muted">
      <TableRow>
        <ActionsTableHead className="w-6" />
        <TableHead>Batch</TableHead>
        <TableHead>Date</TableHead>
        <TableHead>Status</TableHead>
        <TableHead className="text-end">Total (kg)</TableHead>
        <TableHead className="text-end">From Selected (kg)</TableHead>
        <TableHead className="text-end">Old $/kg</TableHead>
        <TableHead className="text-end">New $/kg</TableHead>
        <TableHead className="text-end">Δ $/kg</TableHead>
        <TableHead className="text-end">Total Δ</TableHead>
        <TableHead className="text-end">Change</TableHead>
        <TableHead className="text-end">Bales</TableHead>
      </TableRow>
    </TableHeader>
  );
}
