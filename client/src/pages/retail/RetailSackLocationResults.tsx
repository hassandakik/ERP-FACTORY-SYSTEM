import type { LocationInventoryView, Result, Row } from "./useRetailSackLocationInventory";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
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

function inventoryColumns(view: LocationInventoryView): DataTableColumnInput<Row>[] {
  const { canOffload, selectedSacks, toggleSack, showSack, supplierName, locationName, setOffloadIds } = view;

  return [
    canOffload && {
      id: "select",
      header: "Select",
      phone: "actions",
      cell: (r) =>
        r.status === "receiving" &&
        r.remainingQuantity > 0 && (
          <input
            type="checkbox"
            aria-label={"Select sack " + r.sackReference}
            checked={selectedSacks.includes(r.sackId)}
            disabled={!selectedSacks.includes(r.sackId) && selectedSacks.length >= 50}
            onChange={() => toggleSack(r.sackId)}
          />
        ),
    },
    {
      id: "sack",
      header: "Sack / origin",
      phone: "title",
      cell: (r) => (
        <>
          <Button
            variant="ghost"
            className="h-auto p-0 underline underline-offset-2"
            onClick={() => showSack(r.sackId)}
          >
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
        </>
      ),
    },
    {
      id: "item",
      header: "Item / barcode",
      phone: "wide",
      cell: (r) => (
        <>
          {r.name}
          <span className="block text-xs text-muted-foreground">
            {r.category} · {r.brand} · {r.size} / {r.color}
          </span>
          <span className="block text-xs">
            {r.barcode}
            {r.sku ? " · " + r.sku : ""}
          </span>
        </>
      ),
    },
    { id: "location", header: "Current or last location", cell: (r) => locationName(r.locationId) },
    { id: "status", header: "Status", cell: (r) => statusLabel[r.status] },
    { id: "pieces", header: "Pieces", numeric: true, cell: (r) => pieces(r.quantity) },
    { id: "remaining", header: "Remaining", numeric: true, cell: (r) => pieces(r.remainingQuantity) },
    { id: "unitCost", header: "Unit cost", numeric: true, value: (r) => r.averageCost },
    { id: "remainingCost", header: "Remaining cost", numeric: true, value: (r) => r.remainingValue },
  ];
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
        <DataTable
          wrapperClassName="bg-card"
          columns={inventoryColumns(view)}
          rows={data.rows}
          rowKey={(r) => r.key}
          emptyMessage="No matching tracked sack stock. Try All statuses / history for exhausted sacks."
        />
        {inventoryPagination(view, data)}
      </>
    )
  );
}
