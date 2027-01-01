import type {
  StockReportCompany,
  StockReportUnavailableReason,
  StockSummaryProfitabilityReport,
} from "@shared/stockSummaryProfitability";
import { HttpError } from "../../../lib/httpError";
import { overallStatus } from "./reportChecks";
import type { CompanyReportData, ReportLine, ReportPlace, ReportRow } from "./reportRow";
import {
  groupKey,
  groupReportRows,
  hasActivity,
  lineCategories,
  locationTotals,
  reportRows,
  totalRows,
} from "./reportTotals";
import { addSales, totalSales } from "./profitabilityMath";

export interface ReportCompany {
  companyId: number;
  name: string;
  companyType: string;
  currency: string;
  /** Today in the company's own time zone. */
  today: string;
}

/** Either the figures of a company, or why they cannot be given. Never a zero in their place. */
export type CompanyOutcome =
  | { company: ReportCompany; data: CompanyReportData }
  | {
      company: ReportCompany;
      data: null;
      source: CompanyReportData["source"];
      unavailableReason: StockReportUnavailableReason;
      availableFrom: string | null;
    };

export interface ReportItemFilter {
  /** Group names as `groupKey` writes them; empty means all. */
  groups: readonly string[];
  search: string;
}

export interface ReportRequest {
  startDate: string;
  endDate: string;
  generatedAt: string;
  filter: ReportItemFilter;
}

export function matchesFilter(filter: ReportItemFilter): (place: ReportPlace) => boolean {
  const groups = new Set(filter.groups);
  const search = filter.search.trim().toUpperCase();
  return (place) =>
    (!groups.size || groups.has(groupKey(place))) &&
    (!search || [place.code, place.name].some((text) => text.toUpperCase().includes(search)));
}

/**
 * The filter only chooses what is shown. The checks always cover the whole
 * company scope, so a filter cannot hide a difference or make one up.
 */
export function companyRows(outcome: CompanyOutcome, filter: ReportItemFilter) {
  if (!outcome.data) return { rows: [] as ReportRow[], lines: [] as ReportLine[] };
  const matches = matchesFilter(filter);
  const lines = outcome.data.lines.filter((line) => matches(line.place));
  const opening = outcome.data.opening.filter((entry) => matches(entry.place));
  return { rows: reportRows(outcome.company.companyId, { opening, lines }).filter(hasActivity), lines };
}

/** A supplier partner's margin stays out of a total that also holds other companies. */
export function profitExcludedCompanies(companies: readonly Pick<ReportCompany, "companyId" | "companyType">[]) {
  const partners = companies.filter((company) => company.companyType === "supplier_partner");
  return new Set(companies.length > 1 ? partners.map((company) => company.companyId) : []);
}

const isSupplierPartner = (company: ReportCompany) => company.companyType === "supplier_partner";

function companyReport(outcome: CompanyOutcome, rows: ReportRow[], lines: ReportLine[]): StockReportCompany {
  const { company, data } = outcome;
  return {
    ...company,
    source: data ? data.source : outcome.source,
    available: data !== null,
    unavailableReason: data ? null : outcome.unavailableReason,
    availableFrom: data ? null : outcome.availableFrom,
    profitBasis: isSupplierPartner(company) ? "supplier-partner" : "own-sales",
    status: data ? overallStatus(data.checks.map((check) => check.status)) : "incomplete",
    totals: totalRows(rows),
    inwardsByCategory: lineCategories(lines, ["inwards", "internalIn"]),
    outwardsByCategory: lineCategories(lines, ["outwards", "internalOut"]),
    checks: data?.checks ?? [],
    warnings: data?.warnings ?? [],
  };
}

/**
 * What the chosen companies sold to each other, already inside the total. It is
 * stated, not taken out: how much of it the buyer has sold on is not recorded.
 */
function tradeBetweenCompanies(parts: readonly { outcome: CompanyOutcome; lines: ReportLine[] }[]) {
  const sold = parts.flatMap(({ outcome, lines }) =>
    lines.filter((line) => line.document && line.sales && outcome.data?.groupSales?.has(line.document.id))
  );
  if (!sold.length) return null;
  const { netSales, grossProfit } = totalSales(
    sold.flatMap((line) => (line.sales ? [{ uom: line.place.uom, sales: line.sales }] : []))
  );
  return { netSales, grossProfit, documents: new Set(sold.map((line) => line.document?.label)).size };
}

function groupOptions(outcomes: readonly CompanyOutcome[]) {
  const names = new Map<string, string>();
  for (const { data } of outcomes) {
    for (const { place } of [...(data?.opening ?? []), ...(data?.lines ?? [])]) {
      names.set(groupKey(place), place.groupName.trim());
    }
  }
  return [...names].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name));
}

export function buildReport(request: ReportRequest, outcomes: readonly CompanyOutcome[]) {
  const currency = outcomes[0]?.company.currency ?? "USD";
  if (outcomes.some((outcome) => outcome.company.currency !== currency)) {
    throw HttpError.coded(400, "STOCK_REPORT_MIXED_CURRENCIES");
  }
  const parts = outcomes.map((outcome) => ({ outcome, ...companyRows(outcome, request.filter) }));
  const companies = parts.map((part) => companyReport(part.outcome, part.rows, part.lines));
  const excluded = profitExcludedCompanies(outcomes.map((outcome) => outcome.company));
  const rows = parts
    .flatMap((part) => part.rows)
    .map((row) => (excluded.has(row.companyId) ? { ...row, sales: addSales([]) } : row));
  return {
    startDate: request.startDate,
    endDate: request.endDate,
    generatedAt: request.generatedAt,
    currency,
    status: overallStatus(companies.map((company) => company.status)),
    totals: totalRows(rows),
    profitExcludedCompanyIds: [...excluded],
    tradeBetweenCompanies: tradeBetweenCompanies(parts),
    companies,
    locations: parts.flatMap((part) => locationTotals(part.rows)),
    groups: groupReportRows(rows),
    groupOptions: groupOptions(outcomes),
  } satisfies StockSummaryProfitabilityReport;
}
