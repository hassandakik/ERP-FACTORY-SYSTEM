import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { API } from "@/lib/api/endpoints";
import { readApiJson } from "@/lib/queryClientGetQueryFn";
import type { PosSale } from "./types";

/** Page size the server accepts (LIST_PAGE_MAX_LIMIT). */
const PAGE_LIMIT = 250;
/** 40 pages = 10,000 sales; a longer history is shown but gets no column rules. */
const MAX_PAGES = 40;

interface SalesPage {
  items?: PosSale[];
  hasMore?: boolean;
}

export interface FactoryPosSalesHistory {
  sales: PosSale[];
  /** True only when the server said the last page had no more rows. */
  complete: boolean;
}

/*
 * /api/factory/pos/sales without paging parameters returns a legacy array cut
 * at the server's ceiling, and the only sign of a cut is a response header the
 * shared reader does not expose. The history therefore reads structured pages
 * (the same company-scoped, newest-first query) through the shared reader until
 * a page reports `hasMore: false`. Rows are de-duplicated by id because a sale
 * recorded between two page reads shifts later rows by one.
 */
export async function loadFactoryPosSalesHistory(signal?: AbortSignal): Promise<FactoryPosSalesHistory> {
  const sales: PosSale[] = [];
  const seen = new Set<number>();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    if (signal?.aborted) throw new DOMException("The request was aborted", "AbortError");
    const body = (await readApiJson(`${API.factory.posSales.path}?page=${page}&limit=${PAGE_LIMIT}`, {
      signal,
      on401: "throw",
    })) as SalesPage;
    for (const sale of body.items ?? []) {
      if (seen.has(sale.id)) continue;
      seen.add(sale.id);
      sales.push(sale);
    }
    if (!body.hasMore) return { sales, complete: true };
  }
  return { sales, complete: false };
}

const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

/*
 * Sale #, Date, Customer and Status are scalar fields of the company's own
 * sales. Total is not a rule: each sale carries its own currency, so one
 * numeric facet would compare USD with ZMW. Rules never hide a row's Void
 * action from the rows they keep, and they reset with the company.
 */
export const factoryPosSalesColumns = defineLoadedTableColumns(
  ["saleNumber", "date", "customer", "status"] as const,
  { saleNumber: "Sale #", date: "Date", customer: "Customer", status: "Status" },
  { saleNumber: "text", date: "date", customer: "text", status: "text" },
  {
    saleNumber: (row: PosSale) => text(row.saleNumber),
    date: (row: PosSale) => text(row.txDate),
    customer: (row: PosSale) => text(row.customerName),
    status: (row: PosSale) => text(row.status),
  }
);
