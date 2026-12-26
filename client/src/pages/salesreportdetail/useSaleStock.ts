import { useQueries } from "@tanstack/react-query";
import { locationInventoryLightUrl } from "@/api/inventoryApi";
import { useCompany } from "@/contexts/CompanyContext";
import { apiGetFresh } from "@/lib/api/request";
import { assertCompanyReadSnapshot, captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import type { SalesReportItem, VoucherGroup } from "./types";
import { formatNumericValue } from "./utils";
import { salesReportText } from "@/i18n/catalog/sales-report";

async function readOnHand(url: string, signal: AbortSignal) {
  const scope = captureCompanyReadSnapshot();
  const rows = await apiGetFresh(url, () => salesReportText("sales-report.couldNotLoadCurrent"), { signal });
  assertCompanyReadSnapshot(scope);
  if (!Array.isArray(rows)) throw new Error(salesReportText("sales-report.invalidInventoryResponse"));
  const quantities: Record<number, number> = {};
  for (const row of rows) {
    const qty = Number(row.quantity);
    if (!Number.isSafeInteger(row.stockItemId) || row.quantity == null || !Number.isFinite(qty)) {
      throw new Error(salesReportText("sales-report.invalidInventoryQuantity"));
    }
    quantities[row.stockItemId] = qty;
  }
  return quantities;
}

export function useSaleStock(groups: VoucherGroup[], expanded: Set<number>, allCompanies: boolean) {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  function locationFor(item: SalesReportItem) {
    if (!companyId || ((allCompanies || item.companyId != null) && item.companyId !== companyId)) return null;
    return item.locationId && item.locationId > 0 && item.stockItemId > 0 ? item.locationId : null;
  }

  const locations = new Set<number>();
  for (const group of groups) {
    if (!expanded.has(group.voucherId)) continue;
    for (const item of group.items) {
      const id = locationFor(item);
      if (id) locations.add(id);
    }
  }
  const ids = Array.from(locations);
  const results = useQueries({
    queries: ids.map((id) => {
      const url = locationInventoryLightUrl(id);
      return {
        queryKey: [url, "sale-on-hand", companyId, selectedCompany?.role],
        queryFn: ({ signal }: { signal: AbortSignal }) => readOnHand(url, signal),
        staleTime: 0,
        refetchOnMount: true,
        retry: false,
      };
    }),
  });
  const stock = new Map(ids.map((id, i) => [id, results[i]] as const));
  return (item: SalesReportItem) => {
    const id = locationFor(item);
    const result = id ? stock.get(id) : undefined;
    if (!result || result.isError) return "—";
    if (!result.data) return "…";
    // The compact inventory endpoint omits zero balances.
    return formatNumericValue(result.data[item.stockItemId] ?? 0);
  };
}
