// Extracted from ./useFactoryPendingLoadingsData.ts
import { visibleTabInterval } from "@/lib/queryPolicies";
import { type PendingLoad } from "./FactoryPendingLoadingsTypes";
import { API } from "@/lib/api/endpoints";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { readCompleteOrderSummary } from "@/lib/readCompleteOrderSummary";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

/** The loading orders' complete summary directory; the URL is also its cache-key prefix. */
const LOADING_SUMMARY_URL = `${API.factory.customerOrders.path}?status=LOADING&profile=summary&pageSize=250`;
export const loadingSummaryQuery = (companyId: number | undefined, role: string | null) => ({
  queryKey: companyQueryKey(LOADING_SUMMARY_URL, companyId, "complete-directory", role),
  queryFn: ({ signal }: { signal: AbortSignal }) => readCompleteOrderSummary<PendingLoad>(LOADING_SUMMARY_URL, signal),
  enabled: Boolean(companyId),
  placeholderData: () => undefined,
  refetchInterval: visibleTabInterval(60_000),
});

export const NO_LOADS: PendingLoad[] = [];
/** The column filters' storage key and accessible label. */
export const COLUMN_FILTER_STORE = ["pending-loadings", "factory-loading.pendingLoadingColumnFilters"] as const;

const customerLabel = (load: PendingLoad) =>
  load.customerName || factoryLoadingText("factory-loading.customer3", { customerId: String(load.customerId) });

export function summarizeLoads(loads: PendingLoad[]) {
  return {
    totalBales: loads.reduce((sum, load) => sum + (load.totalQtyBales || 0), 0),
    totalKg: loads.reduce((sum, load) => sum + (Number.parseFloat(load.totalWeightKg || "0") || 0), 0),
    customerCount: new Set(loads.map((load) => load.customerId)).size,
    customerNames: new Map(loads.map((load) => [load.customerId, customerLabel(load)])),
  };
}

function loadMatchesSearch(load: PendingLoad, search: string) {
  if (!search) return true;
  const values = [
    load.customerName,
    String(load.id),
    load.proformaName,
    String(load.proformaIdUsed || ""),
    load.containerNotes,
  ];
  return values.some((value) =>
    String(value || "")
      .toLocaleLowerCase()
      .includes(search)
  );
}

const startedAt = (load: PendingLoad) => Date.parse(load.loadingStartedAt || "") || 0;

function compareLoads(sortOrder: string) {
  return (a: PendingLoad, b: PendingLoad) => {
    if (sortOrder === "bales") return (b.totalQtyBales || 0) - (a.totalQtyBales || 0);
    const difference = startedAt(a) - startedAt(b);
    return sortOrder === "newest" ? -difference : difference;
  };
}

export function filterAndSortLoads(
  loads: PendingLoad[],
  customerFilter: string,
  searchTerm: string,
  sortOrder: string
) {
  const search = searchTerm.trim().toLocaleLowerCase();
  return loads
    .filter((load) => customerFilter === "all" || String(load.customerId) === customerFilter)
    .filter((load) => loadMatchesSearch(load, search))
    .sort(compareLoads(sortOrder));
}

export function groupLoadsByCustomer(visibleLoads: PendingLoad[]) {
  const groups = new Map<number, { customerId: number; customerName: string; loads: PendingLoad[] }>();
  for (const load of visibleLoads) {
    let group = groups.get(load.customerId);
    if (!group) {
      group = { customerId: load.customerId, customerName: customerLabel(load), loads: [] };
      groups.set(load.customerId, group);
    }
    group.loads.push(load);
  }
  return groups;
}
