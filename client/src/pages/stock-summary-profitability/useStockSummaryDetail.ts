import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  STOCK_DETAIL_MAX_LINES,
  type StockReportDetail,
  type StockReportDetailLine,
} from "@shared/stockSummaryProfitability";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { stockSummaryProfitabilityText as text } from "@/i18n/catalog/stock-summary-profitability";
import { API } from "@/lib/api/endpoints";
import { queryClient } from "@/lib/queryClient";
import { detailSection, type DetailView, type OpenedAmount } from "./stockSummaryDetail";

const PAGE = 200;
const linesOf = (page: StockReportDetail) => page.lines;
const lineKey = (line: StockReportDetailLine) => line.key;
const mergePages = (first: StockReportDetail, lines: StockReportDetailLine[]): StockReportDetail => ({
  ...first,
  lines,
});

function detailUrl(query: string, opened: OpenedAmount, more: Record<string, string>): string {
  const params = new URLSearchParams(query);
  params.set("section", detailSection(opened.section));
  if (opened.row.key) params.set("row", opened.row.key);
  for (const [name, value] of Object.entries(more)) params.set(name, value);
  return `${API.reports.stockSummaryProfitabilityDetail.path}?${params}`;
}

/** Every line of the opened amount, for an export; the screen loads them a page at a time. */
export async function allLines(
  query: string,
  opened: OpenedAmount,
  companyId: number | undefined
): Promise<StockReportDetail> {
  const read = (offset: number) =>
    queryClient.fetchQuery<StockReportDetail>({
      queryKey: erpCompanyDataKey(
        detailUrl(query, opened, { offset: String(offset), limit: String(STOCK_DETAIL_MAX_LINES) }),
        companyId
      ),
      staleTime: 0,
      gcTime: 0,
    });
  const first = await read(0);
  const lines = [...first.lines];
  while (lines.length < first.lineCount) {
    const next = await read(lines.length);
    // A file that misses movements is worse than no file.
    if (!next.lines.length || next.lineCount !== first.lineCount)
      throw new Error(text("stock-summary-profitability.changedWhileRead"));
    lines.push(...next.lines);
  }
  return { ...first, lines };
}

export function useStockSummaryDetail(
  query: string,
  opened: OpenedAmount,
  view: DetailView,
  companyId: number | undefined
) {
  const [page, setPage] = useState(1);
  const scope = detailUrl(query, opened, {});
  const lines = useLoadedPages<StockReportDetail, StockReportDetailLine>({
    ...{ page, onPageChange: setPage, scope, rowsOf: linesOf, rowKey: lineKey, merge: mergePages },
    pageQuery: (number) => ({
      queryKey: erpCompanyDataKey(
        detailUrl(query, opened, { offset: String((number - 1) * PAGE), limit: String(PAGE) }),
        companyId
      ),
      enabled: Boolean(companyId),
      refetchOnWindowFocus: false,
    }),
  });
  // The first page already brings the days and the locations.
  const longer = view === "month" || view === "year";
  const breakdown = useQuery<StockReportDetail>({
    queryKey: erpCompanyDataKey(detailUrl(query, opened, { every: view, limit: "1" }), companyId),
    enabled: Boolean(companyId) && longer,
    refetchOnWindowFocus: false,
  });
  const shown = longer ? breakdown : lines;
  return {
    detail: shown.data,
    isError: shown.isError && !shown.data,
    retry: () => shown.refetch(),
    pagination: {
      ...lines.pager,
      pageSize: PAGE,
      total: lines.data?.lineCount ?? 0,
      totalPages: Math.ceil((lines.data?.lineCount ?? 0) / PAGE),
    },
  };
}
