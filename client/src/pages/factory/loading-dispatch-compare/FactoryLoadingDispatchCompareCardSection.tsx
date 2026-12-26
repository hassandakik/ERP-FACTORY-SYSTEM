import type { ArticleComparison } from "@/pages/factory/loading-dispatch-compare/FactoryLoadingDispatchComparePartsTypes";
import type { Dispatch, SetStateAction } from "react";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";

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
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const rules = useToolbarColumnRules(
    canFilter ? rows : [],
    dispatchCompareArticleColumns,
    JSON.stringify([filterScope, filter, search, canFilter]),
    "dispatch-compare-articles",
    t("factory-loading.articleColumnFilters"),
    () => setVisibleCount(PAGE_SIZE)
  );
  const shown = canFilter ? rules.filteredRows : rows;
  return (
    <Card className="min-w-0 border-border bg-white dark:border-blue-500/20 dark:bg-[hsl(var(--factory-hue)_53%_13%)]">
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {renderFactoryLoadingDispatchCompareCardSectionDiv()}
          <Badge variant="secondary">
            {tNode("factory-loading.articles", { printNumber: printNumber(rows.length) })}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SearchArticleOrNameSection search={search} setSearch={setSearch} setVisibleCount={setVisibleCount} />
          <div className="max-w-full overflow-x-auto">
            {renderFilterArticleComparisonStatus(filter, setFilter, setVisibleCount)}
          </div>
        </div>
        {canFilter && rules.controls}
        <NoArticlesMatchThisTable shown={shown} visibleCount={visibleCount} />
        {shown.length > visibleCount && (
          <Button size="sm" variant="outline" onClick={() => setVisibleCount((v) => v + PAGE_SIZE)}>
            {tNode("factory-loading.showMoreRemaining", { printNumber: printNumber(shown.length - visibleCount) })}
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
    <TabsList className="w-max" aria-label={factoryLoadingText("factory-loading.filterArticleComparisonStatus")}>
      {(
        [
          ["all", factoryLoadingText("factory-loading.all2")],
          ["missing", factoryLoadingText("factory-loading.missing")],
          ["extra", factoryLoadingText("factory-loading.extra")],
          ["match", factoryLoadingText("factory-loading.match")],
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
      <h2 className="text-base font-bold">
        <FactoryLoadingMessage k="factory-loading.itemByItemComparison" />
      </h2>
      <p className="text-xs text-muted-foreground">
        <FactoryLoadingMessage k="factory-loading.articleQuantitiesAndVerified" />
      </p>
    </div>
  );
}

function SearchArticleOrNameSection({
  search,
  setSearch,
  setVisibleCount,
}: {
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  setVisibleCount: Dispatch<SetStateAction<number>>;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <SearchField
      wrapperClassName="min-w-[180px] flex-1 sm:max-w-xs"
      className="h-9"
      value={search}
      onValueChange={(v) => {
        setSearch(v);
        setVisibleCount(PAGE_SIZE);
      }}
      placeholder={t("factory-loading.searchArticleOrName")}
      data-testid="input-compare-article-search"
    />
  );
}

function NoArticlesMatchThisTable({ shown, visibleCount }: { shown: ArticleComparison[]; visibleCount: number }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <DataTable
      className="text-xs"
      minimumWidth="900px"
      wrapperClassName="rounded-xl"
      emptyMessage={t("factory-loading.noArticlesMatchThis")}
      columns={[
        {
          id: "article",
          header: t("factory-loading.article"),
          cell: (article) => (
            <>
              <p className="font-mono font-semibold">{article.articleCode}</p>
              <p className="mt-0.5 max-w-[240px] truncate text-muted-foreground">{article.productName || "—"}</p>
              {article.priorityRank !== null && (
                <p className="text-[11px] text-blue-600">
                  {tNode("factory-loading.priority", { priorityRank: article.priorityRank })}
                </p>
              )}
            </>
          ),
        },
        {
          id: "pending",
          header: t("factory-loading.pendingLoading"),
          ...mono,
          cell: (article) => printNumber(article.expectedQty),
        },
        {
          id: "scanned",
          header: t("factory-loading.scanned"),
          ...mono,
          cell: (article) => printNumber(article.scannedQty),
        },
        {
          id: "missing",
          header: t("factory-loading.missing"),
          align: "end",
          className: (article) =>
            cn("font-mono", (article.missingQty ?? 0) > 0 && "font-bold text-warning-soft-foreground"),
          cell: (article) => printNumber(article.missingQty),
        },
        {
          id: "extra",
          header: t("factory-loading.extra"),
          align: "end",
          className: (article) => cn("font-mono", article.extraQty > 0 && "font-bold text-destructive-soft-foreground"),
          cell: (article) => (article.expectedQty === null ? "—" : printNumber(article.extraQty)),
        },
        {
          id: "loadingKg",
          header: t("factory-loading.loadingKg"),
          ...mono,
          cell: (article) => printNumber(article.expectedWeightKg, 3),
        },
        {
          id: "scannedKg",
          header: t("factory-loading.scannedKg"),
          ...mono,
          cell: (article) => printNumber(article.scannedWeightKg, 3),
        },
        {
          id: "kgDifference",
          header: t("factory-loading.kgDifference"),
          ...mono,
          cell: (article) =>
            printNumber(
              article.expectedWeightKg === null ? null : article.expectedWeightKg - article.scannedWeightKg,
              3
            ),
        },
        {
          id: "result",
          header: t("factory-loading.result"),
          cell: (article) => <StatusBadge value={article.status} />,
        },
      ]}
      rows={shown.slice(0, visibleCount)}
      rowKey={(article) => article.articleCode}
      rowProps={(article) => ({ "data-testid": "compare-article-" + article.articleCode })}
    />
  );
}
