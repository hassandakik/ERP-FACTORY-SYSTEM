import { formatUsd } from "@/lib/moneyDisplay";
// Extracted from ./ProductionSummary.tsx
import { Badge } from "@/components/ui/badge";
import { TableCell, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/formatNumber";
import { type RawStockRow } from "./ProductionSummaryHelpers";

export function renderTableRow(row: RawStockRow, remaining: number) {
  return (
    <TableRow
      key={row.id ?? JSON.stringify([row.supplierId, row.supplierName, row.sourceType, row.categoryId])}
      data-testid={`row-raw-stock-${row.id ?? row.supplierId}`}
    >
      <TableCell className="font-medium" data-testid={`text-container-${row.id}`}>
        {row.containerNumber || row.supplierName || "—"}
      </TableCell>
      <TableCell className="text-end font-mono">{formatNumber(parseFloat(row.receivedKg || "0"))}</TableCell>
      <TableCell className="text-end font-mono">{formatNumber(parseFloat(row.usedKg || "0"))}</TableCell>
      <TableCell className="text-end font-mono">
        <Badge variant={remaining <= 0 ? "secondary" : "default"}>{formatNumber(remaining)}</Badge>
      </TableCell>
      <TableCell className="text-end font-mono text-muted-foreground">
        {formatUsd(row.costPerKg || "0", 4)}
      </TableCell>
    </TableRow>
  );
}

export function renderLoadingSkeleton() {
  return (
    <div className="space-y-6" data-testid="loading-skeleton">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-28 w-full" />
        ))}
      </div>
      <Skeleton className="h-32 w-full" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
      <Skeleton className="h-64 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
