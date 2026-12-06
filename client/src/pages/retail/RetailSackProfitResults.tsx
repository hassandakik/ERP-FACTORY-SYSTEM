import type { SackProfitMetrics, SackProfitReport } from "@shared/retailSackProfitability";
import { Button } from "@/components/ui/button";
import {
  GroupComparison,
  ItemProfit,
  ProfitSummary,
  ReportPagination,
  SackComparison,
  reportNumber,
} from "./RetailSackProfitTables";
import { profitGroups, profitPageSize, type ProfitReportView } from "./useRetailSackProfitReport";

type ResultsProps = { view: ProfitReportView; data: SackProfitReport };

function InventorySummary({ summary }: { summary: SackProfitMetrics }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      <span>
        Sold <strong>{reportNumber(summary.soldQuantity)}</strong>
      </span>
      <span>
        Remaining <strong>{reportNumber(summary.remainingQuantity)}</strong>
      </span>
      <span>
        Remaining inventory <strong>${reportNumber(summary.remainingCost)}</strong>
      </span>
      <span>
        In transit <strong>{reportNumber(summary.inTransitQuantity)}</strong>
      </span>
      <span>
        Written off{" "}
        <strong>
          {reportNumber(summary.lostQuantity)} · ${reportNumber(summary.lossCost)}
        </strong>
      </span>
    </div>
  );
}

function GroupControls({ view }: { view: ProfitReportView }) {
  if (view.scope.sackId) return <h2 className="font-semibold">Items by location</h2>;
  const { group, selection, setGroup, open, applied } = view;
  return (
    <>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Compare by">
        {profitGroups.map((name) => (
          <Button
            key={name}
            variant={group === name ? "default" : "outline"}
            size="sm"
            aria-pressed={group === name}
            onClick={() => setGroup(name)}
          >
            {name}
          </Button>
        ))}
      </div>
      {group === "Sacks" && selection.selected.length > 0 && (
        <Button
          size="sm"
          disabled={selection.selected.length < 2}
          onClick={() => open(applied, undefined, selection.selected)}
        >
          Compare selected ({selection.selected.length})
        </Button>
      )}
    </>
  );
}

function ComparisonTable({ view, data }: ResultsProps) {
  const { group, scope, selection, applied, open } = view;
  if (scope.sackId) {
    if (data.itemTotal) return <ItemProfit totals={data.summary} items={data.items} />;
    return (
      <p className="rounded-md border p-4 text-sm">Item-level results appear after the sack contents are available.</p>
    );
  }
  if (group === "Sacks") {
    return (
      <SackComparison
        rows={data.rows}
        totals={data.summary}
        selected={selection.selected}
        onOpen={(id) => open(applied, id, scope.compared)}
        onSelect={selection.toggle}
      />
    );
  }
  const suppliers = group === "Suppliers";
  function openGroup(key: string) {
    view.setGroup("Sacks");
    const filters = suppliers
      ? { ...applied, supplierId: key }
      : { ...applied, baleType: key, baleTypeMissing: key ? "" : "true" };
    open(filters, undefined, scope.compared);
  }
  return (
    <GroupComparison
      group={suppliers ? "Supplier" : "Bale type"}
      rows={suppliers ? data.suppliers : data.baleTypes}
      totals={data.summary}
      onOpen={openGroup}
    />
  );
}

function ResultPagination({ view, data }: ResultsProps) {
  const detail = Boolean(view.scope.sackId);
  const total = detail ? data.itemTotal : data.total;
  if (total <= profitPageSize || (!detail && view.group !== "Sacks")) return null;
  return (
    <ReportPagination
      offset={view.offset}
      count={detail ? data.items.length : data.rows.length}
      total={total}
      next={detail ? data.nextItemOffset : data.nextOffset}
      onPage={view.onPage}
    />
  );
}

export function RetailSackProfitResults({ view }: { view: ProfitReportView }) {
  const { report, data, detail } = view;
  if (report.isLoading)
    return (
      <p role="status" className="p-4 text-sm">
        Loading sack profitability…
      </p>
    );
  if (report.isError)
    return (
      <p role="alert" className="rounded-md border p-4 text-sm text-destructive">
        {report.error.message}
      </p>
    );
  if (!data) return null;
  if (!data.total)
    return (
      <p role="status" className="rounded-md border p-5 text-sm">
        {view.scope.sackId
          ? "This sack has no reportable rows for the selected filters."
          : "No sacks match the selected filters."}
      </p>
    );
  return (
    <>
      {detail?.status === "reversed" && (
        <p className="rounded-md border bg-muted/40 p-3 text-sm">
          This receipt was reversed. Its original cost records the amount booked when the sack arrived. The reversal
          removed its inventory and excluded the receipt from comparisons.
        </p>
      )}
      <ProfitSummary totals={data.summary} />
      <InventorySummary summary={data.summary} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <GroupControls view={view} />
      </div>
      <ComparisonTable view={view} data={data} />
      <ResultPagination view={view} data={data} />
      <p className="text-xs text-muted-foreground">
        All amounts in USD. Net sales exclude tax and include refunds. COGS includes damaged returns that were never
        restocked. Remaining inventory includes pieces in transit. Totals cover every matching row.
      </p>
    </>
  );
}
