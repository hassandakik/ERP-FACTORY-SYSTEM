import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { StockReportOptions, StockSummaryProfitabilityReport } from "@shared/stockSummaryProfitability";
import { getDefaultPeriodValue, type PeriodFilterValue } from "@/components/ui/period-filter";
import { useCompany } from "@/contexts/CompanyContext";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { stockSummaryProfitabilityText as text } from "@/i18n/catalog/stock-summary-profitability";
import { useDebounce } from "@/hooks/use-debounce";
import { queryCompanyIdentity } from "@/lib/frontendDataArchitecture";
import { API } from "@/lib/api/endpoints";
import { toIsoLocalDate } from "@/lib/format/dates";
import { groupName } from "./stockSummaryRows";

export interface ReportChoices {
  /** Empty means every company the user may read; the page starts with the active one. */
  companyIds: string[];
  locationIds: string[];
  groups: string[];
}

/** Before the first record of any company, so that "All time" has the first day the server asks for. */
const FIRST_DAY = "2000-01-01";

/** "All time" has no dates of its own: it runs from the first record until today. */
export function reportDates(period: PeriodFilterValue): { startDate: string; endDate: string } {
  if (period.preset !== "all_time") return { startDate: period.fromDate, endDate: period.toDate };
  return { startDate: FIRST_DAY, endDate: toIsoLocalDate(new Date()) };
}

const startingChoices = (companyId: number | undefined): ReportChoices => ({
  companyIds: companyId ? [String(companyId)] : [],
  locationIds: [],
  groups: [],
});

export function reportQuery(period: PeriodFilterValue, choices: ReportChoices, search: string): URLSearchParams {
  const params = new URLSearchParams(reportDates(period));
  if (choices.companyIds.length) params.set("companyIds", choices.companyIds.join(","));
  if (choices.locationIds.length) params.set("locationIds", choices.locationIds.join(","));
  for (const group of choices.groups) params.append("group", group);
  if (search) params.set("search", search);
  return params;
}

/** The locations of the chosen companies; the company is named when there are several. */
export function locationChoices(options: StockReportOptions | undefined, companyIds: readonly string[]) {
  const companies = (options?.companies ?? []).filter(
    (company) => !companyIds.length || companyIds.includes(String(company.companyId))
  );
  return companies.flatMap((company) =>
    company.locations.map((location) => ({
      id: location.id,
      name: companies.length > 1 ? `${location.name} · ${company.name}` : location.name,
    }))
  );
}

export function useStockSummaryReport() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const [period, setPeriod] = useState<PeriodFilterValue>(() => getDefaultPeriodValue("this_month"));
  const [choices, setChoices] = useState(() => startingChoices(companyId));
  const [search, setSearch] = useState("");
  const settledSearch = useDebounce(search.trim(), 300);

  useEffect(() => {
    setChoices(startingChoices(companyId));
    setSearch("");
  }, [companyId]);

  const optionsQuery = useQuery<StockReportOptions>({
    queryKey: erpCompanyDataKey(API.reports.stockSummaryProfitabilityOptions.path, companyId),
    enabled: selectedCompany?.companyType === "erp",
  });
  const companyIdentity = queryCompanyIdentity(
    erpCompanyDataKey(API.reports.stockSummaryProfitability.path, companyId)
  );
  const everyCompany = (optionsQuery.data?.companies ?? []).map((company) => String(company.companyId));
  const companyIds = choices.companyIds.length ? choices.companyIds : everyCompany;
  const { startDate, endDate } = reportDates(period);
  const reportable = selectedCompany?.companyType === "erp" && Boolean(startDate && endDate);
  const query = reportQuery(period, { ...choices, companyIds }, settledSearch).toString();
  const report = useQuery<StockSummaryProfitabilityReport>({
    queryKey: erpCompanyDataKey(`${API.reports.stockSummaryProfitability.path}?${query}`, companyId),
    enabled: reportable,
    refetchOnWindowFocus: false,
    // Keep the page steady while a filter changes, but never show another company's figures.
    placeholderData: (previous, previousQuery) =>
      previousQuery && queryCompanyIdentity(previousQuery.queryKey) === companyIdentity ? previous : undefined,
  });

  const locations = useMemo(
    () => locationChoices(optionsQuery.data, choices.companyIds),
    [optionsQuery.data, choices.companyIds]
  );
  const groups = (report.data?.groupOptions ?? []).map((group) => ({ id: group.key, name: groupName(group.name) }));
  const chooseCompanies = (companyIds: string[]) => setChoices({ companyIds, locationIds: [], groups: [] });

  const named = (choicesOf: readonly { id: string | number; name: string }[], ids: readonly string[]) =>
    ids.map((id) => choicesOf.find((choice) => String(choice.id) === id)?.name ?? id).join(", ");

  return {
    selectedCompany,
    period,
    setPeriod,
    choices,
    setChoices,
    chooseCompanies,
    search,
    setSearch,
    companies: (optionsQuery.data?.companies ?? []).map(({ companyId: id, name }) => ({ id, name })),
    locations,
    groups,
    query,
    report,
    /** The filters an export has to name: without them its figures would look like the whole stock. */
    shownFilters: [
      { label: text("stock-summary-profitability.locations"), value: named(locations, choices.locationIds) },
      { label: text("stock-summary-profitability.stockGroups"), value: named(groups, choices.groups) },
      { label: text("stock-summary-profitability.search"), value: settledSearch },
    ].filter((filter) => filter.value),
    activeFilters: [
      choices.companyIds.length !== 1 || choices.companyIds[0] !== String(companyId),
      choices.locationIds.length > 0,
      choices.groups.length > 0,
    ].filter(Boolean).length,
    clear: () => {
      setChoices(startingChoices(companyId));
      setSearch("");
    },
  };
}

export type StockSummaryModel = ReturnType<typeof useStockSummaryReport>;
