// Extracted from ./FactoryLoadingDispatchCompare.tsx to keep that module under the source-size cap.
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { PillTabButton, TabsList } from "@/components/ui/tabs";
import { PAGE_SIZE, printNumber, StatusBadge } from "./FactoryLoadingDispatchCompareParts";
import { useFactoryLoadingDispatchCompareState } from "./useFactoryLoadingDispatchCompareState";
import { SearchField } from "@/components/ui/search-field";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { dispatchCompareArticleColumns } from "./dispatchCompareArticleColumns";

const mono = { align: "end", className: "font-mono" } as const;

export function useFactoryLoadingDispatchCompareState2() {
  const {
    allTripsEnded,
    canReconcile,
    companyId,
    comparison,
    filter,
    financialReconciliation,
    isSupervisor,
    missingFromLoading,
    navigate,
    orderId,
    refreshAllReconciliation,
    removalReason,
    removeConfirmed,
    removeOpen,
    removeSelected,
    removing,
    result,
    rows,
    s,
    search,
    selectAllMissing,
    selectedCurrent,
    selectedId,
    selectedKg,
    setFilter,
    setRemovalReason,
    setRemoveConfirmed,
    setRemoveOpen,
    setSearch,
    setSelectedMissing,
    setVisibleCount,
    valid,
    visibleCount,
  } = useFactoryLoadingDispatchCompareState();
  return {
    allTripsEnded,
    canReconcile,
    companyId,
    comparison,
    filter,
    financialReconciliation,
    isSupervisor,
    missingFromLoading,
    navigate,
    orderId,
    refreshAllReconciliation,
    removalReason,
    removeConfirmed,
    removeOpen,
    removeSelected,
    removing,
    result,
    rows,
    s,
    search,
    selectAllMissing,
    selectedCurrent,
    selectedId,
    selectedKg,
    setFilter,
    setRemovalReason,
    setRemoveConfirmed,
    setRemoveOpen,
    setSearch,
    setSelectedMissing,
    setVisibleCount,
    valid,
    visibleCount,
  };
}

export function FactoryLoadingDispatchCompareCardSection({
  filterScope,
  canFilter,
  filter,
  rows,
  search,
  setFilter,
  setSearch,
  setVisibleCount,
  visibleCount,
}: Pick<
  ReturnType<typeof useFactoryLoadingDispatchCompareState2>,
  "filter" | "rows" | "search" | "setFilter" | "setSearch" | "setVisibleCount" | "visibleCount"
> & { filterScope: string; canFilter: boolean }) {
  const rules = useToolbarColumnRules(
    canFilter ? rows : [],
    dispatchCompareArticleColumns,
    JSON.stringify([filterScope, filter, search, canFilter]),
    "dispatch-compare-articles",
    "Article column filters",
    () => setVisibleCount(PAGE_SIZE)
  );
  const shown = canFilter ? rules.filteredRows : rows;
  return (
    <Card className="min-w-0 border-border bg-white dark:border-blue-500/20 dark:bg-[hsl(var(--factory-hue)_53%_13%)]">
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {renderFactoryLoadingDispatchCompareCardSectionDiv()}
          <Badge variant="secondary">{printNumber(rows.length)} articles</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            wrapperClassName="min-w-[180px] flex-1 sm:max-w-xs"
            className="h-9"
            value={search}
            onValueChange={(v) => {
              setSearch(v);
              setVisibleCount(PAGE_SIZE);
            }}
            placeholder="Search article or name"
            data-testid="input-compare-article-search"
          />
          <div className="max-w-full overflow-x-auto">
            {renderFilterArticleComparisonStatus(filter, setFilter, setVisibleCount)}
          </div>
        </div>
        {canFilter && rules.controls}
        <DataTable
          className="text-xs"
          minimumWidth="900px"
          wrapperClassName="rounded-xl"
          emptyMessage="No articles match this filter."
          columns={[
            {
              id: "article",
              header: "Article",
              cell: (article) => (
                <>
                  <p className="font-mono font-semibold">{article.articleCode}</p>
                  <p className="mt-0.5 max-w-[240px] truncate text-muted-foreground">{article.productName || "—"}</p>
                  {article.priorityRank !== null && (
                    <p className="text-[11px] text-blue-600">Priority {article.priorityRank}</p>
                  )}
                </>
              ),
            },
            { id: "pending", header: "Pending Loading", ...mono, cell: (article) => printNumber(article.expectedQty) },
            { id: "scanned", header: "Scanned", ...mono, cell: (article) => printNumber(article.scannedQty) },
            {
              id: "missing",
              header: "Missing",
              align: "end",
              className: (article) =>
                cn("font-mono", (article.missingQty ?? 0) > 0 && "font-bold text-warning-soft-foreground"),
              cell: (article) => printNumber(article.missingQty),
            },
            {
              id: "extra",
              header: "Extra",
              align: "end",
              className: (article) =>
                cn("font-mono", article.extraQty > 0 && "font-bold text-destructive-soft-foreground"),
              cell: (article) => (article.expectedQty === null ? "—" : printNumber(article.extraQty)),
            },
            {
              id: "loadingKg",
              header: "Loading KG",
              ...mono,
              cell: (article) => printNumber(article.expectedWeightKg, 3),
            },
            {
              id: "scannedKg",
              header: "Scanned KG",
              ...mono,
              cell: (article) => printNumber(article.scannedWeightKg, 3),
            },
            {
              id: "kgDifference",
              header: "KG difference",
              ...mono,
              cell: (article) =>
                printNumber(
                  article.expectedWeightKg === null ? null : article.expectedWeightKg - article.scannedWeightKg,
                  3
                ),
            },
            { id: "result", header: "Result", cell: (article) => <StatusBadge value={article.status} /> },
          ]}
          rows={shown.slice(0, visibleCount)}
          rowKey={(article) => article.articleCode}
          rowProps={(article) => ({ "data-testid": "compare-article-" + article.articleCode })}
        />
        {shown.length > visibleCount && (
          <Button size="sm" variant="outline" onClick={() => setVisibleCount((v) => v + PAGE_SIZE)}>
            Show more ({printNumber(shown.length - visibleCount)} remaining)
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function renderFilterArticleComparisonStatus(
  filter: import("./FactoryLoadingDispatchComparePartsTypes").Filter,
  setFilter: React.Dispatch<React.SetStateAction<import("./FactoryLoadingDispatchComparePartsTypes").Filter>>,
  setVisibleCount: React.Dispatch<React.SetStateAction<number>>
) {
  return (
    <TabsList className="w-max" aria-label="Filter article comparison status">
      {(
        [
          ["all", "All"],
          ["missing", "Missing"],
          ["extra", "Extra"],
          ["match", "Match"],
        ] as const
      ).map(([value, label]) => (
        <PillTabButton
          key={value}
          selected={filter === value}
          onClick={() => {
            setFilter(value);
            setVisibleCount(PAGE_SIZE);
          }}
        >
          {label}
        </PillTabButton>
      ))}
    </TabsList>
  );
}

function renderFactoryLoadingDispatchCompareCardSectionDiv() {
  return (
    <div>
      <h2 className="text-base font-bold">Item-by-item comparison</h2>
      <p className="text-xs text-muted-foreground">
        Article quantities and verified KG; expand differences using the filters below.
      </p>
    </div>
  );
}
