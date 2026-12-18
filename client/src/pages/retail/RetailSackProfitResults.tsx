import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import type { SackProfitMetrics, SackProfitReport } from "@shared/retailSackProfitability";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type ResultsProps = { view: ProfitReportView; data: SackProfitReport };

function InventorySummary({ summary }: { summary: SackProfitMetrics }) {
  const formatDisplayUsd = useDisplayUsdFormatter();
  const { t } = useModuleTranslation(retailCatalog);

  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2 rounded-lg border bg-card p-3 text-sm">
      <span>
        {t("retail.retailSackProfitResults.sold")} <strong>{reportNumber(summary.soldQuantity)}</strong>
      </span>
      <span>
        {t("retail.retailSackProfitResults.remaining")} <strong>{reportNumber(summary.remainingQuantity)}</strong>
      </span>
      <span>
        {t("retail.retailSackProfitResults.remainingInventory")}{" "}
        <strong>{formatDisplayUsd(summary.remainingCost, 2)}</strong>
      </span>
      <span>
        {t("retail.retailSackProfitResults.inTransit")} <strong>{reportNumber(summary.inTransitQuantity)}</strong>
      </span>
      <span>
        {t("retail.retailSackProfitResults.writtenOff")}{" "}
        <strong>
          {reportNumber(summary.lostQuantity)} · {formatDisplayUsd(summary.lossCost, 2)}
        </strong>
      </span>
    </div>
  );
}

function GroupControls({ view }: { view: ProfitReportView }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  if (view.scope.sackId)
    return <h2 className="font-semibold">{t("retail.retailSackProfitResults.itemsByLocation")}</h2>;
  const { group, selection, setGroup, open, applied } = view;
  return (
    <>
      <ToggleGroup aria-label={t("retail.retailSackProfitResults.compareBy")}>
        {profitGroups.map((name) => (
          <ToggleGroupItem pressed={group === name} key={name} onClick={() => setGroup(name)}>
            {name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {group === "Sacks" && selection.selected.length > 0 && (
        <Button
          size="sm"
          disabled={selection.selected.length < 2}
          onClick={() => open(applied, undefined, selection.selected)}
        >
          {tNode("retail.retailSackProfitResults.compareSelected", { count: selection.selected.length })}
        </Button>
      )}
    </>
  );
}

function ComparisonTable({ view, data }: ResultsProps) {
  const { t } = useModuleTranslation(retailCatalog);

  const { group, scope, selection, applied, open } = view;
  if (scope.sackId) {
    if (data.itemTotal) return <ItemProfit totals={data.summary} items={data.items} />;
    return (
      <p className="rounded-md border p-4 text-sm">
        {t("retail.retailSackProfitResults.itemLevelResultsAppearAfterThe")}
      </p>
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
  const { t } = useModuleTranslation(retailCatalog);

  const { report, data, detail } = view;
  if (report.isLoading) return <LoadingState title={t("retail.retailSackProfitResults.loadingSackProfitability")} />;
  if (report.isError)
    return (
      <ErrorState description={report.error.message} actionLabel="Try again" onAction={() => void report.refetch()} />
    );
  if (!data) return null;
  if (!data.total)
    return (
      <EmptyState
        title={
          view.scope.sackId
            ? "This sack has no reportable rows for the selected filters."
            : "No sacks match the selected filters."
        }
      />
    );
  return (
    <>
      {detail?.status === "reversed" && (
        <p className="rounded-md border bg-muted/40 p-3 text-sm">
          {t("retail.retailSackProfitResults.thisReceiptWasReversedItsOriginal")}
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
        Amounts are display equivalents of USD records. Net sales exclude tax and include refunds. COGS includes damaged
        returns that were never restocked. Remaining inventory includes pieces in transit. Totals cover every matching
        row.
      </p>
    </>
  );
}
