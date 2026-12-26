import { scopedHistoryViewState } from "@/hooks/use-history-view-state";
// Extracted from ./useProductionComparisonModel.ts
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { useMobileCardTable } from "@/components/ui/mobile-card-table";
import type { Preset, ReportData } from "./types";
import { lastMonthRange, lastYearRange, thisMonthRange, thisYearRange, todayStr, yesterdayStr } from "./utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

const useView = scopedHistoryViewState("factory-production-comparison");

/** One period's production report cache key; the worker selection is at WORKER_KEY_INDEX. */
const reportKey = (companyId: number | undefined, range: readonly [string, string], workers: string, role: unknown) =>
  companyQueryKey(
    "/api/factory/production-value-report",
    companyId,
    range[0],
    range[1],
    workers,
    "production-comparison",
    role
  );
const WORKER_KEY_INDEX = 4;

/**
 * While only the worker selection changes, the loaded report stays on screen so the filters stay
 * mounted and an open worker picker does not close mid-selection. A different company, role or
 * period never shows the previous report.
 */
function keepWhileOnlyWorkersChange(currentKey: readonly unknown[]) {
  return (previous: ReportData | undefined, previousQuery?: { queryKey: readonly unknown[] }) => {
    const key = previousQuery?.queryKey;
    const sameScope =
      key?.length === currentKey.length &&
      key.every((part, index) => index === WORKER_KEY_INDEX || Object.is(part, currentKey[index]));
    return sameScope ? previous : undefined;
  };
}

export function useProductionComparisonFilters() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const role = selectedCompany?.role ?? null;
  const [preset, setPreset] = useView<Preset>("preset", "month");

  const [customA, setCustomA] = useView<[string, string]>("customA", [todayStr(), todayStr()]);
  const [customB, setCustomB] = useView<[string, string]>("customB", [yesterdayStr(), yesterdayStr()]);

  // Filters — multi-select for category and grade
  const [filterCategories, setFilterCategories] = useView<string[]>("filterCategories", []);
  const [filterGrades, setFilterGrades] = useView<string[]>("filterGrades", []);
  const [filterProduct, setFilterProduct] = useView("filterProduct", "");
  // Worker filter (multi-select by worker ID)
  const [filterWorkers, setFilterWorkers] = useView<string[]>("filterWorkers", []);
  // Supplier mix breakdown filter
  const [filterSuppliers, setFilterSuppliers] = useView<string[]>("filterSuppliers", []);
  const isPhoneLayout = useErpPhoneLayout();
  const [phoneTableView, setPhoneTableView] = useView("phoneTableView", false);
  const comparisonCards = useMobileCardTable(!phoneTableView);

  const { data: workers = [] } = useQuery<{ id: number; fullName: string; active?: boolean }[]>({
    queryKey: companyQueryKey("/api/factory/workers?profile=picker", companyId, role),
    enabled: Boolean(companyId),
    placeholderData: () => undefined,
    staleTime: 60_000,
  });

  const { data: baleProducts = [] } = useQuery<
    Array<{ code: string; articleCode?: string | null; nameAr?: string | null }>
  >({
    queryKey: companyQueryKey("/api/factory/bale-products?profile=picker", companyId, role),
    enabled: Boolean(companyId),
    placeholderData: () => undefined,
    staleTime: 60_000,
  });

  // Worker categories — the filter only offers the pressing-team workers.
  const workerOptions = useWorkerOptions(companyId, role, workers);

  const arabicNameByArticle = useMemo(() => {
    const map = new Map<string, string>();
    const add = createAdd({ map });
    for (const product of baleProducts) {
      add(product.articleCode, product.nameAr);
      add(product.code, product.nameAr);
    }
    return map;
  }, [baleProducts]);

  // Stable key for the query cache / request param.
  const workerIdsParam = useMemo(() => [...filterWorkers].sort().join(","), [filterWorkers]);

  const [rangeA, rangeB] = useMemo<[[string, string], [string, string]]>(() => {
    if (preset === "today-yesterday")
      return [
        [todayStr(), todayStr()],
        [yesterdayStr(), yesterdayStr()],
      ];
    if (preset === "month") return [thisMonthRange(), lastMonthRange()];
    if (preset === "year") return [thisYearRange(), lastYearRange()];
    return [customA, customB];
  }, [preset, customA, customB]);

  const labelA =
    preset === "today-yesterday"
      ? t("factory-production.today")
      : preset === "month"
        ? t("factory-production.thisMonth")
        : preset === "year"
          ? t("factory-production.thisYear")
          : t("factory-production.periodA");
  const labelB =
    preset === "today-yesterday"
      ? t("factory-production.yesterday")
      : preset === "month"
        ? t("factory-production.lastMonth")
        : preset === "year"
          ? t("factory-production.lastYear")
          : t("factory-production.periodB");

  const qA = useQuery<ReportData>({
    queryKey: reportKey(companyId, rangeA, workerIdsParam, role),
    enabled: Boolean(companyId),
    staleTime: 0,
    placeholderData: keepWhileOnlyWorkersChange(reportKey(companyId, rangeA, workerIdsParam, role)),
    queryFn: async () => {
      const params = new URLSearchParams({
        from: rangeA[0],
        to: rangeA[1],
        view: "production-comparison",
        valuationMode: "selling",
      });
      if (workerIdsParam) params.set("workerIds", workerIdsParam);
      const r = await fetch(`/api/factory/production-value-report?${params}`, { credentials: "include" });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message ?? t("factory-production.requestFailed"));
      return r.json();
    },
  });

  const qB = useQuery<ReportData>({
    queryKey: reportKey(companyId, rangeB, workerIdsParam, role),
    enabled: Boolean(companyId),
    staleTime: 0,
    placeholderData: keepWhileOnlyWorkersChange(reportKey(companyId, rangeB, workerIdsParam, role)),
    queryFn: async () => {
      const params = new URLSearchParams({
        from: rangeB[0],
        to: rangeB[1],
        view: "production-comparison",
        valuationMode: "selling",
      });
      if (workerIdsParam) params.set("workerIds", workerIdsParam);
      const r = await fetch(`/api/factory/production-value-report?${params}`, { credentials: "include" });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message ?? t("factory-production.requestFailed"));
      return r.json();
    },
  });
  return {
    preset,
    setPreset,
    customA,
    setCustomA,
    customB,
    setCustomB,
    filterCategories,
    setFilterCategories,
    filterGrades,
    setFilterGrades,
    filterProduct,
    setFilterProduct,
    filterWorkers,
    setFilterWorkers,
    filterSuppliers,
    setFilterSuppliers,
    isPhoneLayout,
    phoneTableView,
    setPhoneTableView,
    comparisonCards,
    workerOptions,
    arabicNameByArticle,
    rangeA,
    rangeB,
    labelA,
    labelB,
    qA,
    qB,
  };
}

function useWorkerOptions(
  companyId: number | undefined,
  role: string | null,
  workers: { id: number; fullName: string; active?: boolean }[]
) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { data: workerCategories = [] } = useQuery<{ id: number; name: string; workerIds: number[] }[]>({
    queryKey: companyQueryKey("/api/factory/worker-categories", companyId, role),
    enabled: Boolean(companyId),
    placeholderData: () => undefined,
    staleTime: 60000,
    queryFn: async () => {
      const r = await fetch("/api/factory/worker-categories", { credentials: "include" });
      if (!r.ok) throw new Error(t("factory-production.failedToLoadWorker"));
      return r.json();
    },
  });

  // Only workers belonging to a "pressing" category are selectable.  When no such
  // category exists yet, fall back to every active worker so the filter still works.
  const workerOptions = useMemo(() => {
    const pressingIds = new Set<number>();
    for (const cat of workerCategories) {
      if (!(cat.name || "").toLowerCase().includes("pressing")) continue;
      for (const id of Array.isArray(cat.workerIds) ? cat.workerIds : []) pressingIds.add(Number(id));
    }
    const active = workers.filter((w) => w.active !== false);
    const pool = pressingIds.size > 0 ? active.filter((w) => pressingIds.has(w.id)) : active;
    return pool
      .slice()
      .sort((a, b) => (a.fullName || "").localeCompare(b.fullName || ""))
      .map((w) => ({ value: String(w.id), label: w.fullName }));
  }, [workers, workerCategories]);
  return workerOptions;
}

function createAdd({ map }: { map: Map<string, string> }) {
  return (key: string | null | undefined, nameAr: string | null | undefined) => {
    const normalized = (key || "").trim().toUpperCase();
    const name = (nameAr || "").trim();
    if (normalized && name) map.set(normalized, name);
  };
}
