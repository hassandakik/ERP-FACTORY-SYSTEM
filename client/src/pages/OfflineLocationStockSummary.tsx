import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import { parseSavedInventoryRows } from "@/pages/location-inventory/savedLocationDirectory";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
export function OfflineLocationStockSummary({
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
  const locations = new Map<number, { name: string; quantity: number; items: Set<number>; units: Set<string> }>();
  for (const row of saved?.rows ?? []) {
    const v = locations.get(row.locationId) ?? {
      name: row.locationName,
      quantity: 0,
      items: new Set<number>(),
      units: new Set<string>(),
    };
    v.quantity += Number(row.quantity);
    v.items.add(row.stockItemId);
    v.units.add(row.stockItemUom);
    locations.set(row.locationId, v);
  }
  return (
    <section className="space-y-4 sm:p-4 md:p-6" aria-labelledby="offline-location-summary-heading">
      <h2 id="offline-location-summary-heading" className="text-xl font-semibold">
        Location Summary
      </h2>
      <p className="text-sm text-muted-foreground">
        Saved quantity-only summary from one complete authorized inventory capture. Costs, values, totals across mixed
        units, drilldowns, exports, and edits require a connection.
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
            pageKey="offline-location-summary"
            scrollLabel="Saved location quantities"
          >
            <TableHeader>
              <TableRow>
                <TableHead>Location</TableHead>
                <TableHead>Items</TableHead>
                <TableHead>Quantity</TableHead>
                <TableHead>Units</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...locations.entries()]
                .sort(([, a], [, b]) => a.name.localeCompare(b.name))
                .map(([id, v]) => (
                  <TableRow key={id}>
                    <TableCell>{v.name}</TableCell>
                    <TableCell>{v.items.size}</TableCell>
                    <TableCell>{v.quantity}</TableCell>
                    <TableCell>{[...v.units].sort().join(", ")}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </ErpListTable>
        </>
      )}
    </section>
  );
}
