import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { parseSavedInventoryRows } from "@/pages/location-inventory/savedLocationDirectory";
export function OfflineClosingStockSummary({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const saved = reads
    .map((r) => parseSavedInventoryRows(r, now))
    .filter((r) => r !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  const groups = new Map<string, { quantity: number; units: Set<string>; items: Set<number> }>();
  for (const row of saved?.rows ?? []) {
    const name = row.stockGroupName ?? "Ungrouped";
    const g = groups.get(name) ?? { quantity: 0, units: new Set<string>(), items: new Set<number>() };
    g.quantity += Number(row.quantity);
    g.units.add(row.stockItemUom);
    g.items.add(row.stockItemId);
    groups.set(name, g);
  }
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-closing-stock-heading">
      <h2 id="offline-closing-stock-heading" className="text-xl font-semibold">
        Closing Stock Summary
      </h2>
      <p className="text-sm text-muted-foreground">
        Saved quantity-only summary from one complete authorized inventory capture. Exact saved group drilldowns are
        available; rates, values, grand totals, exports, and carry-forward require a connection.
      </p>
      {!saved ? (
        <p role="status">A complete inventory capture wasn’t saved for this company.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            As of saved capture {new Date(saved.cachedAt).toLocaleString()}. No other snapshot is combined.
          </p>
          <ErpListTable
            companyId={companyId}
            pageKey="offline-closing-stock"
            scrollLabel="Saved closing stock quantities"
          >
            <TableHeader>
              <TableRow>
                <TableHead>Group</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Quantity</TableHead>
                <TableHead>Units</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...groups.entries()]
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([name, g]) => (
                  <TableRow key={name}>
                    <TableCell>{name}</TableCell>
                    <TableCell>{g.items.size}</TableCell>
                    <TableCell>{g.quantity}</TableCell>
                    <TableCell>{[...g.units].sort().join(", ")}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
