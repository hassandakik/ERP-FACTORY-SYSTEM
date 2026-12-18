import type { LocationInventoryView, Result, Row } from "./useRetailSackLocationInventory";
import { RetailReportMetric } from "./RetailReportPresentation";
import { Badge } from "@/components/ui/badge";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumnInput } from "@/components/ui/data-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, RetailMessage } from "@/i18n/catalog/retail";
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
        <RetailMessage k="retail.retailSackLocationResults.previous" />
      </Button>
      <span>
        {data.total ? offset + 1 : 0}
        <RetailMessage
          k="retail.retailSackLocationResults.ofRows"
          params={{ min: Math.min(offset + data.rows.length, data.total), total: data.total.toLocaleString() }}
        />
      </span>
      <Button
        variant="outline"
        disabled={data.nextOffset === null || inventory.isFetching}
        onClick={() => setOffset(data.nextOffset ?? 0)}
      >
        <RetailMessage k="retail.retailSackLocationResults.next" />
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
            <RetailMessage
              k="retail.retailSackLocationResults.from"
              params={{ supplierName: supplierName(r.supplierId), locationName: locationName(r.originalLocationId) }}
            />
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
    {
      id: "status",
      header: "Status",
      cell: (r) => (
        <Badge
          variant={r.status === "available" ? "success" : r.status === "receiving" ? "warning" : "muted"}
          className="whitespace-normal"
        >
          {statusLabel[r.status]}
        </Badge>
      ),
    },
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
        <RetailMessage k="retail.retailSackLocationResults.selectReceivingSacksOnPage" />
      </Button>
      <Button variant="outline" size="sm" disabled={!selectedSacks.length} onClick={() => setSelectedSacks([])}>
        <RetailMessage k="retail.retailSackLocationResults.clearSelection" />
      </Button>
      <Button
        disabled={!selectedSacks.length || inventory.isFetching}
        onClick={() => setOffloadIds([...selectedSacks])}
      >
        <RetailMessage
          k="retail.retailSackLocationResults.offloadSelectedSacks"
          params={{ count: selectedSacks.length }}
        />
      </Button>
      <span className="text-xs text-muted-foreground">
        <RetailMessage k="retail.retailSackLocationResults.selectUpTo50SacksReview" />
      </span>
    </div>
  );
}

function locationValuation(view: LocationInventoryView, summary: Result["summary"]) {
  const { filters } = view;

  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <span>
        <RetailMessage
          k="retail.retailSackLocationResults.receivingCost"
          params={{ usd: usd(summary.receivingValue) }}
        />
      </span>
      <span>
        <RetailMessage
          k="retail.retailSackLocationResults.availableCost"
          params={{ usd: usd(summary.availableValue) }}
        />
      </span>
      {["sold", "discarded", "all"].includes(filters.status) && (
        <>
          <span>
            <RetailMessage
              k="retail.retailSackLocationResults.soldOriginalCost"
              params={{ pieces: pieces(summary.soldQuantity), usd: usd(summary.soldValue) }}
            />
          </span>
          <span>
            <RetailMessage
              k="retail.retailSackLocationResults.discardedOriginalCost"
              params={{ pieces: pieces(summary.discardedQuantity), usd: usd(summary.discardedValue) }}
            />
          </span>
        </>
      )}
    </div>
  );
}

function inventoryBalances(summary: Result["summary"]) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 min-[360px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
      {[
        ["Remaining pieces", pieces(summary.remainingQuantity)],
        ["Remaining cost", usd(summary.remainingValue)],
        ["Receiving pieces", pieces(summary.receivingQuantity)],
        ["Available pieces", pieces(summary.availableQuantity)],
        ["In transit", pieces(summary.inTransitQuantity ?? 0)],
      ].map(([label, value]) => (
        <RetailReportMetric key={label} label={label} value={value} />
      ))}
    </div>
  );
}

export function InventoryResults({ view }: { view: LocationInventoryView }) {
  const { t } = useModuleTranslation(retailCatalog);

  const { inventory, canOffload, data, summary } = view;
  return inventory.isError ? (
    <ErrorState
      description={inventory.error.message}
      actionLabel="Try again"
      onAction={() => void inventory.refetch()}
    />
  ) : inventory.isLoading ? (
    <LoadingState title={t("retail.retailSackLocationResults.loadingExactSackInventory")} />
  ) : (
    data &&
    summary && (
      <>
        {inventoryBalances(summary)}
        {locationValuation(view, summary)}
        <p className="text-xs text-muted-foreground">
          {t("retail.retailSackLocationResults.totalsIncludeEveryMatchingRowNot")}
        </p>
        {canOffload && offloadSelection(view)}
        <DataTable
          wrapperClassName="bg-card"
          mobileLayout="cards"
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
