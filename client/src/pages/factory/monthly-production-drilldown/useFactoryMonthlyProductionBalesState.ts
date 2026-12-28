// Extracted from ./FactoryMonthlyProductionDrilldown.tsx
import { useState } from "react";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { useLocation, useRoute, useSearch } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { duoMobileText } from "@/i18n/iphoneDuoMobileTranslations";
import {
  periodQuery,
  requestJson,
  root,
  validMonths,
  type Bale,
  type DailyProductionGroup,
  type Product,
} from "./FactoryMonthlyProductionWorkers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

const ENDPOINT = "/api/factory/monthly-production-matrix/bales";
type BaleView = "condensed" | "detailed";

type BaleResponse = {
  product: Product;
  months: string[];
  workerId: number;
  page: number;
  view: BaleView;
  limit: number;
  totalBales: number;
  totalWeightKg: string;
  totalRows: number;
  unfilteredRows?: number;
  headerFilters?: string;
  groups: DailyProductionGroup[];
  bales: Bale[];
};

/** One list per view: dated totals when condensed, single bales when detailed. */
type ProductionRow = DailyProductionGroup | Bale;
const productionRowsOf = (response: BaleResponse): ProductionRow[] => [...response.groups, ...response.bales];
const productionRowKey = (row: ProductionRow) => ("id" in row ? row.id : `${row.date}|${row.productName}`);
const mergeProductionRows = (first: BaleResponse, rows: ProductionRow[]): BaleResponse => ({
  ...first,
  groups: rows.filter((row): row is DailyProductionGroup => !("id" in row)),
  bales: rows.filter((row): row is Bale => "id" in row),
});

/** A product, a worker (0 is "unassigned") and months that a link can really point at. */
function isDrilldown(productId: number, workerId: number, months: string) {
  const known = Number.isSafeInteger(productId) && productId > 0 && Number.isSafeInteger(workerId) && workerId >= 0;
  return known && validMonths(months);
}

function pageParams(base: string, page: number, view: BaleView, headerFilters: string) {
  const params = new URLSearchParams(base + "&page=" + page + "&view=" + view);
  if (headerFilters) params.set("headerFilters", headerFilters);
  return params;
}

export function useFactoryMonthlyProductionBalesState() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const lang = useOptionalApplicationLanguage()?.language ?? "en";
  const dt = (key: Parameters<typeof duoMobileText>[0]) => duoMobileText(key, lang);
  const [, match] = useRoute("/factory/monthly-production-matrix/:productId/bales/:workerId");
  const [, navigate] = useLocation();
  const query = new URLSearchParams(useSearch());
  const months = query.get("months") ?? "";
  const name = query.get("name") || factoryProductionText("factory-production.unassigned");
  const productId = Number(match?.productId);
  const workerId = Number(match?.workerId);
  const { selectedCompany } = useCompany();
  const [view, setView] = useState<BaleView>("condensed");
  const scope = JSON.stringify([selectedCompany?.id, selectedCompany?.role, productId, workerId, months, view]);
  const empty = { scope, page: 1, headerFilters: "" };
  const [saved, setSaved] = useState(empty);
  if (saved.scope !== scope) setSaved(empty);
  const { page, headerFilters } = saved.scope === scope ? saved : empty;
  const setPage = (nextPage: number) => setSaved({ scope, page: nextPage, headerFilters });
  const setHeaderFilters = (encoded: string) => setSaved({ scope, page: 1, headerFilters: encoded });
  const changeView = (nextView: BaleView) => setView(nextView);
  const baseParams = periodQuery(productId, months) + "&workerId=" + workerId;
  const enabled = isDrilldown(productId, workerId, months);
  const { data, error, isLoading, refetch, pager } = useLoadedPages<BaleResponse, ProductionRow>({
    page,
    onPageChange: setPage,
    scope: scope + headerFilters,
    rowsOf: productionRowsOf,
    rowKey: productionRowKey,
    merge: mergeProductionRows,
    pageQuery: (requestedPage) => ({
      queryKey: companyQueryKey(
        ENDPOINT,
        selectedCompany?.id,
        productId,
        workerId,
        months,
        view,
        requestedPage,
        selectedCompany?.role ?? null,
        headerFilters
      ),
      enabled: !!selectedCompany?.id && enabled,
      queryFn: createQueryFn({
        rowParams: pageParams(baseParams, requestedPage, view, headerFilters),
        headerFilters,
        t,
      }),
      placeholderData: () => undefined,
      staleTime: 60_000,
    }),
  });
  const backToWorkers = () =>
    navigate(root + "/" + productId + "/workers?months=" + encodeURIComponent(query.get("returnMonths") || months));
  const totalPages = Math.max(1, Math.ceil((data?.totalRows ?? 0) / (data?.limit ?? 100)));
  return {
    backToWorkers,
    filterScope: scope,
    headerFilters,
    setHeaderFilters,
    facetParams: baseParams + "&view=" + view,
    changeView,
    data,
    dt,
    enabled,
    error,
    isLoading,
    pager,
    months,
    name,
    refetch,
    totalPages,
    view,
  };
}

function createQueryFn({
  rowParams,
  headerFilters,
  t,
}: {
  rowParams: URLSearchParams;
  headerFilters: string;
  t: typeof factoryProductionText;
}) {
  return async () => {
    const response = await requestJson<BaleResponse>(ENDPOINT + "?" + rowParams.toString());
    if (headerFilters && response.headerFilters !== headerFilters)
      throw new Error(t("factory-production.columnFilteredResponseDoes"));
    return response;
  };
}
