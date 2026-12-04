// Extracted from ./RawStockOperationsPanelSection.tsx
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ActionsTableHead } from "../../ActionsTableHead";

export function RawStockRecalcBatchesHeader() {
  return (
    <TableHeader className="bg-muted">
      <TableRow>
        <ActionsTableHead className="w-6" />
        <TableHead>Batch</TableHead>
        <TableHead>Date</TableHead>
        <TableHead>Status</TableHead>
        <TableHead className="text-right">Total (kg)</TableHead>
        <TableHead className="text-right">From Selected (kg)</TableHead>
        <TableHead className="text-right">Old $/kg</TableHead>
        <TableHead className="text-right">New $/kg</TableHead>
        <TableHead className="text-right">Δ $/kg</TableHead>
        <TableHead className="text-right">Total Δ</TableHead>
        <TableHead className="text-right">Change</TableHead>
        <TableHead className="text-right">Bales</TableHead>
      </TableRow>
    </TableHeader>
  );
}
