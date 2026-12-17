import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErpListTable } from "@/erp-core/ErpListTable";
import type { SavedStockQueryRead } from "@/pages/stock-query/savedStockQuery";
import { parseSavedInventoryRows, parseSavedLocationDirectory } from "./savedLocationDirectory";
import { formatDateTime } from "@/lib/format";
import { offlineApi } from "@/lib/api/offlineEndpoints";

export function OfflineLocationDirectory({
  companyId,
  reads,
  now,
}: {
  companyId: number;
  reads: readonly SavedStockQueryRead[];
  now: number;
}) {
  const saved = reads
    .map((read) => parseSavedLocationDirectory(read, now))
    .filter((read) => read !== null)
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  const inventory = reads
    .map((read) => parseSavedInventoryRows(read, now, true))
    .filter((read) => read !== null)
    .filter((read) => {
      const requested = new URLSearchParams(window.location.search);
      requested.delete("tab");
      if (![...requested.keys()].length) return read.label === offlineApi.inventory;
      const expected = new URLSearchParams(requested);
      expected.sort();
      const actual = new URL(read.label, "https://offline.invalid");
      actual.searchParams.sort();
      return actual.pathname === offlineApi.inventory && actual.searchParams.toString() === expected.toString();
    })
    .sort((a, b) => b.cachedAt - a.cachedAt)[0];
  return (
    <section className="flex flex-col gap-4 sm:p-4 md:p-6" aria-labelledby="offline-location-directory-heading">
      <div>
        <h2 className="text-xl font-semibold" id="offline-location-directory-heading">
          Inventory by Location
        </h2>
        <p className="text-sm text-muted-foreground">
          Saved location directory and complete stock-row capture · read only. Costs, values, calculated totals,
          negative-stock checks, movements, details, exports, sharing, schedules, and edits require a connection.
        </p>
      </div>
      {!saved ? (
        <p role="status">The Inventory by Location directory wasn’t saved for this company. Reconnect to open it.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Saved at {formatDateTime(saved.cachedAt)}</p>
          {saved.locations.length === 0 ? (
            <p>No locations in this saved directory.</p>
          ) : (
            <ErpListTable companyId={companyId} pageKey="inventory-locations" scrollLabel="Saved inventory locations">
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>City</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Country</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {saved.locations.map((location) => (
                  <TableRow key={location.id}>
                    <TableCell className="font-mono font-medium">{location.code}</TableCell>
                    <TableCell>{location.name}</TableCell>
                    <TableCell>{location.city ?? "—"}</TableCell>
                    <TableCell>{location.state ?? "—"}</TableCell>
                    <TableCell>{location.country ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </ErpListTable>
          )}
        </>
      )}
      {!inventory ? (
        <p role="status">
          Stock rows weren’t saved as a complete authorized company capture. Reconnect to view balances.
        </p>
      ) : (
        <>
          <h3 className="text-lg font-semibold">Saved stock rows</h3>
          <p className="text-sm text-muted-foreground">
            Captured independently at {formatDateTime(inventory.cachedAt)} · page {inventory.page} of{" "}
            {inventory.totalPages}. No combined valuation or total is reported.
          </p>
          {inventory.rows.length === 0 ? (
            <p>No stock rows in this saved capture.</p>
          ) : (
            <ErpListTable companyId={companyId} pageKey="inventory-stock-rows" scrollLabel="Saved inventory stock rows">
              <TableHeader>
                <TableRow>
                  <TableHead>Location</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead>Group</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Quantity</TableHead>
                  <TableHead>Unit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inventory.rows.map((row) => (
                  <TableRow key={row.inventoryId}>
                    <TableCell>{row.locationName}</TableCell>
                    <TableCell className="font-mono font-medium">{row.stockItemCode}</TableCell>
                    <TableCell>{row.stockItemName}</TableCell>
                    <TableCell>{row.stockGroupName ?? "—"}</TableCell>
                    <TableCell>{row.categoryName ?? "—"}</TableCell>
                    <TableCell>{row.quantity}</TableCell>
                    <TableCell>{row.stockItemUom}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </ErpListTable>
          )}
        </>
      )}
    </section>
  );
}
