// Extracted from ./RawStockOperationsPanelSection.tsx
import { Checkbox } from "@/components/ui/checkbox";
import { TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function RawStockRecalcContainersHeader({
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
          <Checkbox
            aria-label="Select all"
            checked={allSelected}
            onCheckedChange={toggleAll}
            data-testid="checkbox-select-all"
          />
        </TableHead>
        <TableHead>Container</TableHead>
        <TableHead>Status</TableHead>
        <TableHead>Supplier</TableHead>
        <TableHead className="text-end">Received (kg)</TableHead>
        <TableHead className="text-end">Remaining (kg)</TableHead>
        <TableHead className="text-end">Current $/kg</TableHead>
        <TableHead className="text-end">Corrected $/kg</TableHead>
        <TableHead className="text-end">Change</TableHead>
      </TableRow>
    </TableHeader>
  );
}
