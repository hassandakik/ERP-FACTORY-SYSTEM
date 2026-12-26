import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { API } from "@/lib/api/endpoints";
import { loadCompleteStructuredList, type StructuredListPage } from "@/lib/completeStructuredList";
import { readApiJson } from "@/lib/queryClientGetQueryFn";
import type { PosSale } from "./types";
import { factorySalesText } from "@/i18n/catalog/factory-sales";

export interface FactoryPosSalesHistory {
  sales: PosSale[];
  /** True only when the server said the last page had no more rows. */
  complete: boolean;
}

/*
 * /api/factory/pos/sales without paging parameters returns a legacy array cut
 * at the server's ceiling. The history reads every structured page of the same
 * company-scoped, newest-first query through the shared reader instead (see
 * completeStructuredList.ts); past 40 pages (10,000 sales) it gets no rules.
 */
export async function loadFactoryPosSalesHistory(signal?: AbortSignal): Promise<FactoryPosSalesHistory> {
  const { rows, complete } = await loadCompleteStructuredList<PosSale>(
    async (page, limit) =>
      (await readApiJson(`${API.factory.posSales.path}?page=${page}&limit=${limit}`, {
        signal,
        on401: "throw",
      })) as StructuredListPage<PosSale>,
    { signal }
  );
  return { sales: rows, complete };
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
  labelSet(
    {
      saleNumber: "factory-sales.sale2",
      date: "factory-sales.date",
      customer: "factory-sales.customer",
      status: "factory-sales.status",
    },
    factorySalesText
  ),
  { saleNumber: "text", date: "date", customer: "text", status: "text" },
  {
    saleNumber: (row: PosSale) => text(row.saleNumber),
    date: (row: PosSale) => text(row.txDate),
    customer: (row: PosSale) => text(row.customerName),
    status: (row: PosSale) => text(row.status),
  }
);
