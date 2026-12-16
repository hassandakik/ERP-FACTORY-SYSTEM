// Extracted from ./StockMovementDialog.tsx
export function StockMovementTableHead() {
  return (
    <thead className="sticky top-0 z-10">
      <tr className="bg-muted border-b">
        <th rowSpan={2} className="text-start align-bottom px-3 py-2 border-e font-semibold w-28">
          Month
        </th>
        <th colSpan={3} className="text-center px-2 py-1.5 border-e font-semibold text-muted-foreground">
          Opening
        </th>
        <th colSpan={3} className="text-center px-2 py-1.5 border-e font-semibold text-success-soft-foreground">
          Stock In
        </th>
        <th colSpan={3} className="text-center px-2 py-1.5 border-e font-semibold text-destructive-soft-foreground">
          Stock Out
        </th>
        <th colSpan={3} className="text-center px-2 py-1.5 font-semibold text-primary">
          Closing
        </th>
      </tr>
      <tr className="bg-muted/70 border-b text-xs">
        <th className="text-end px-3 py-1.5 font-medium text-muted-foreground border-e">Qty</th>
        <th className="text-end px-3 py-1.5 font-medium text-muted-foreground border-e">Rate</th>
        <th className="text-end px-3 py-1.5 font-medium text-muted-foreground border-e">Value</th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-success-soft-foreground">Qty</th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-success-soft-foreground">Rate</th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-success-soft-foreground">Value</th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-destructive-soft-foreground">Qty</th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-destructive-soft-foreground">Rate</th>
        <th className="text-end px-3 py-1.5 font-medium border-e text-destructive-soft-foreground">Value</th>
        <th className="text-end px-3 py-1.5 font-medium text-primary">Qty</th>
        <th className="text-end px-3 py-1.5 font-medium text-primary">Rate</th>
        <th className="text-end px-3 py-1.5 font-medium text-primary">Value</th>
      </tr>
    </thead>
  );
}
