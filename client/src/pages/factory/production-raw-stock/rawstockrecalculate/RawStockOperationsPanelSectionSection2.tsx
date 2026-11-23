// Extracted from ./RawStockOperationsPanelSection.tsx
import { Checkbox } from "@/components/ui/checkbox";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function RawStockOperationsPanelSectionSection2({
  allSelected,
  toggleAll,
}: {
  allSelected: boolean;
  toggleAll: () => void;
}) {
  return (
    <TableHeader className="bg-muted">
      <TableRow>
        <TableHead className="w-10">
          <Checkbox checked={allSelected} onCheckedChange={toggleAll} data-testid="checkbox-select-all" />
        </TableHead>
        <TableHead>Container</TableHead>
        <TableHead>Status</TableHead>
        <TableHead>Supplier</TableHead>
        <TableHead className="text-right">Received (kg)</TableHead>
        <TableHead className="text-right">Remaining (kg)</TableHead>
        <TableHead className="text-right">Current $/kg</TableHead>
        <TableHead className="text-right">Corrected $/kg</TableHead>
        <TableHead className="text-right">Change</TableHead>
      </TableRow>
    </TableHeader>
  );
}
