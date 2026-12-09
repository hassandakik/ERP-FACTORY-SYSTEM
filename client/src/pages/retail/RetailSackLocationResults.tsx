import type { LocationInventoryView, Result, Row } from "./useRetailSackLocationInventory";
import { Button } from "@/components/ui/button";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
const statusLabel = {
  receiving: "Receiving — not offloaded",
  available: "Available — offloaded",
  in_transit: "In transit",
  sold: "Sold",
  discarded: "Discarded",
};
const pieces = (n: number) => n.toLocaleString();
const usd = (s: string) => "USD " + s;
function inventoryPagination(view: LocationInventoryView, data: Result) {
  const { offset, inventory, setOffset } = view;

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <Button
        variant="outline"
        disabled={!offset || inventory.isFetching}
        onClick={() => setOffset(Math.max(0, offset - 50))}
      >
        Previous
      </Button>
      <span>
        {data.total ? offset + 1 : 0}–{Math.min(offset + data.rows.length, data.total)} of {data.total.toLocaleString()}{" "}
        rows
      </span>
      <Button
        variant="outline"
        disabled={data.nextOffset === null || inventory.isFetching}
        onClick={() => setOffset(data.nextOffset ?? 0)}
      >
        Next
      </Button>
    </div>
  );
}

function inventoryRow(view: LocationInventoryView, r: Row) {
  const { canOffload, selectedSacks, toggleSack, showSack, supplierName, locationName, setOffloadIds } = view;

  return (
    <tr key={r.key} className="border-t">
      {canOffload && (
        <td className="p-2">
          {r.status === "receiving" && r.remainingQuantity > 0 && (
            <input
              type="checkbox"
              aria-label={"Select sack " + r.sackReference}
              checked={selectedSacks.includes(r.sackId)}
              disabled={!selectedSacks.includes(r.sackId) && selectedSacks.length >= 50}
              onChange={() => toggleSack(r.sackId)}
            />
          )}
        </td>
      )}
      <td className="p-2">
        <Button variant="ghost" className="h-auto p-0 underline underline-offset-2" onClick={() => showSack(r.sackId)}>
          {r.sackReference}
        </Button>
        <span className="block text-xs text-muted-foreground">
          {r.sackCode} · {r.receivedDate}
        </span>
        <span className="block text-xs">
          {supplierName(r.supplierId)} · From {locationName(r.originalLocationId)}
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="h-auto p-0 underline underline-offset-2"
          onClick={() => setOffloadIds([r.sackId])}
        >
          {canOffload && r.status === "receiving" ? "Offload sack" : "Movement history"}
        </Button>
      </td>
      <td className="py-2">
        {r.name}
        <span className="block text-xs text-muted-foreground">
          {r.category} · {r.brand} · {r.size} / {r.color}
        </span>
        <span className="block text-xs">
          {r.barcode}
          {r.sku ? " · " + r.sku : ""}
        </span>
      </td>
      <td>{locationName(r.locationId)}</td>
      <td>{statusLabel[r.status]}</td>
      <td className="text-right tabular-nums">{pieces(r.quantity)}</td>
      <td className="text-right tabular-nums">{pieces(r.remainingQuantity)}</td>
      <td className="text-right tabular-nums">{r.averageCost}</td>
      <td className="p-2 text-right tabular-nums">{r.remainingValue}</td>
    </tr>
  );
}

function offloadSelection(view: LocationInventoryView) {
  const { pageReceivingIds, inventory, setSelectedSacks, selectedSacks, setOffloadIds } = view;

  return (
    <div className="flex flex-wrap gap-2 items-center">
      <Button
        variant="outline"
        size="sm"
        disabled={!pageReceivingIds.length || inventory.isFetching}
        onClick={() => setSelectedSacks((p) => [...new Set([...p, ...pageReceivingIds])].slice(0, 50))}
      >
        Select receiving sacks on page
      </Button>
      <Button variant="outline" size="sm" disabled={!selectedSacks.length} onClick={() => setSelectedSacks([])}>
        Clear selection
      </Button>
      <Button
        disabled={!selectedSacks.length || inventory.isFetching}
        onClick={() => setOffloadIds([...selectedSacks])}
      >
        Offload {selectedSacks.length} selected sacks
      </Button>
      <span className="text-xs text-muted-foreground">
        Select up to 50 sacks; review all remaining pieces before transfer.
      </span>
    </div>
  );
}

function locationValuation(view: LocationInventoryView, summary: Result["summary"]) {
  const { filters } = view;

  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <span>Receiving cost: {usd(summary.receivingValue)}</span>
      <span>Available cost: {usd(summary.availableValue)}</span>
      {["sold", "discarded", "all"].includes(filters.status) && (
        <>
          <span>
            Sold: {pieces(summary.soldQuantity)} · {usd(summary.soldValue)} original cost
          </span>
          <span>
            Discarded: {pieces(summary.discardedQuantity)} · {usd(summary.discardedValue)} original cost
          </span>
        </>
      )}
    </div>
  );
}

function inventoryBalances(summary: Result["summary"]) {
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {[
        ["Remaining pieces", pieces(summary.remainingQuantity)],
        ["Remaining cost", usd(summary.remainingValue)],
        ["Receiving pieces", pieces(summary.receivingQuantity)],
        ["Available pieces", pieces(summary.availableQuantity)],
        ["In transit", pieces(summary.inTransitQuantity ?? 0)],
      ].map(([label, value]) => (
        <div className="rounded-lg border bg-card p-3" key={label}>
          <p className="text-xs text-muted-foreground">{label}</p>
          <strong className="block text-xl tabular-nums break-words">{value}</strong>
        </div>
      ))}
    </div>
  );
}

export function InventoryResults({ view }: { view: LocationInventoryView }) {
  const { inventory, canOffload, data, summary } = view;
  return inventory.isError ? (
    <div role="alert" className="rounded border p-4 text-sm text-destructive">
      {inventory.error.message}
    </div>
  ) : inventory.isLoading ? (
    <p>Loading exact sack inventory…</p>
  ) : (
    data &&
    summary && (
      <>
        {inventoryBalances(summary)}
        {locationValuation(view, summary)}
        <p className="text-xs text-muted-foreground">
          Totals include every matching row, not just the current page. History does not count as remaining stock.
        </p>
        {canOffload && offloadSelection(view)}
        <div className="overflow-x-auto rounded-lg border bg-card">
          <MobileCardsTable className="w-full text-left text-sm">
            <thead className="bg-muted/40">
              <tr>
                {canOffload && <th className="p-2">Select</th>}
                <th className="p-2">Sack / origin</th>
                <th>Item / barcode</th>
                <th>Current or last location</th>
                <th>Status</th>
                <th className="text-right">Pieces</th>
                <th className="text-right">Remaining</th>
                <th className="text-right">Unit cost</th>
                <th className="p-2 text-right">Remaining cost</th>
              </tr>
            </thead>
            <tbody>{data.rows.map((r) => inventoryRow(view, r))}</tbody>
          </MobileCardsTable>
          {!data.rows.length && (
            <p className="p-4 text-sm text-muted-foreground">
              No matching tracked sack stock. Try All statuses / history for exhausted sacks.
            </p>
          )}
        </div>
        {inventoryPagination(view, data)}
      </>
    )
  );
}
