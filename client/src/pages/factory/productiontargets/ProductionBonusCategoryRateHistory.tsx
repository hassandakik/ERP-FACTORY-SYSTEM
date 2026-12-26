// Complete, searchable, paged history of Production Bonus category-rate versions.
import { defined } from "@shared/defined";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readCompleteHistory } from "@/lib/readCompleteHistory";
import { isBonusCategoryDate } from "@shared/productionTargetBonusCategoryRates";
import { categoryRatesEndpoint as endpoint, type CategoryRate } from "./productionBonusCategoryRatesApi";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

function rateMatchesSearch(row: CategoryRate, historySearch: string) {
  return [
    row.categoryLabel,
    row.effectiveFrom,
    row.ratePerExtraBale,
    row.note,
    row.enabled ? "enabled" : "disabled",
  ].some((value) =>
    String(value ?? "")
      .toLowerCase()
      .includes(historySearch.trim().toLowerCase())
  );
}

export function useCategoryRateHistory(companyId: number | undefined, asOf: string) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const history = useQuery({
    queryKey: [endpoint, "complete-history", companyId, asOf],
    enabled: historyOpen && !!companyId && isBonusCategoryDate(asOf),
    queryFn: ({ signal }) =>
      readCompleteHistory<CategoryRate>(
        endpoint + "?" + new URLSearchParams({ asOf }),
        defined(companyId, "company id"),
        (row) => {
          if (!Number.isSafeInteger(row.id) || row.id <= 0) throw new Error(t("factory-production.invalidRateVersion"));
          return String(row.id);
        },
        signal
      ),
  });
  const matchingHistory = useMemo(
    () => (history.isError ? [] : (history.data?.items ?? []).filter((row) => rateMatchesSearch(row, historySearch))),
    [history.data, history.isError, historySearch]
  );
  const historyPages = Math.max(1, Math.ceil(matchingHistory.length / 100));
  const activeHistoryPage = Math.min(historyPage, historyPages);
  useEffect(() => setHistoryPage(1), [companyId, asOf, historySearch]);
  return {
    history,
    historySearch,
    setHistorySearch,
    setHistoryOpen,
    setHistoryPage,
    matchingHistory,
    historyPages,
    activeHistoryPage,
  };
}

type CategoryRateHistoryState = ReturnType<typeof useCategoryRateHistory>;

export function CategoryRateHistory({ state }: { state: CategoryRateHistoryState }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const { history, historySearch, setHistorySearch, setHistoryOpen, matchingHistory, activeHistoryPage } = state;
  return (
    <details className="text-xs" onToggle={(event) => setHistoryOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer text-muted-foreground">
        {tNode("factory-production.rateChangeHistory", {
          value: history.data ? "(" + history.data.items.length + ")" : "",
        })}
      </summary>
      {history.isFetching && <p role="status">{t("factory-production.loadingCompleteRateHistory")}</p>}
      {history.isError && (
        <div role="alert">
          {history.error.message}{" "}
          <Button type="button" size="sm" onClick={() => void history.refetch()}>
            {t("factory-production.retry")}
          </Button>
        </div>
      )}
      {history.data && !history.isError && (
        <>
          <Input
            aria-label={t("factory-production.searchRateHistory")}
            value={historySearch}
            onChange={(event) => setHistorySearch(event.target.value)}
            placeholder={t("factory-production.categoryDateAmountStatus")}
            className="mt-2"
          />
          <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
            {matchingHistory.slice((activeHistoryPage - 1) * 100, activeHistoryPage * 100).map((version) => (
              <div key={version.id} className="flex flex-wrap justify-between gap-3 border-b py-1">
                <span>
                  {version.categoryLabel} · {version.effectiveFrom}
                  {version.note ? " · " + version.note : ""}
                </span>
                <span className="tabular-nums">
                  {version.enabled ? "$" + version.ratePerExtraBale : t("factory-production.disabled")}
                </span>
              </div>
            ))}
            {!matchingHistory.length && <p>{t("factory-production.noMatchingRateVersions")}</p>}
          </div>
          <CategoryRateHistoryPager state={state} />
        </>
      )}
    </details>
  );
}

function CategoryRateHistoryPager({ state }: { state: CategoryRateHistoryState }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const { matchingHistory, activeHistoryPage, historyPages, setHistoryPage } = state;
  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={activeHistoryPage <= 1}
        onClick={() => setHistoryPage(activeHistoryPage - 1)}
      >
        {t("factory-production.previous")}
      </Button>
      <span>
        {tNode("factory-production.matchesPage", { count: matchingHistory.length, activeHistoryPage, historyPages })}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={activeHistoryPage >= historyPages}
        onClick={() => setHistoryPage(activeHistoryPage + 1)}
      >
        {t("factory-production.next")}
      </Button>
    </div>
  );
}
