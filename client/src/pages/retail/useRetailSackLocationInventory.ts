import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { useCan } from "@/hooks/useCan";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSackOperatorAccess } from "./useSackOperatorAccess";
import { getJson, type Location } from "./retailInventoryTypes";
import type { SupplierOption } from "./retailSupplierImportTypes";
import { API } from "@/lib/api/endpoints";
import { retailText } from "@/i18n/catalog/retail";
export type Status = "remaining" | "receiving" | "available" | "in_transit" | "sold" | "discarded" | "all";
type Filters = {
  sackId: string;
  sackIds: string;
  sackReference: string;
  locationId: string;
  supplierId: string;
  search: string;
  status: Status;
  category: string;
  brand: string;
  size: string;
  color: string;
};
export type Row = {
  key: string;
  sackId: number;
  sackReference: string;
  sackCode: string;
  supplierId: number;
  receivedDate: string;
  originalLocationId: number;
  locationId: number;
  rowNumber: number;
  variantId: number;
  barcode: string;
  status: Exclude<Status, "remaining" | "all">;
  name: string;
  category: string;
  brand: string;
  size: string;
  color: string;
  sku: string;
  originalQuantity: number;
  quantity: number;
  remainingQuantity: number;
  value: string;
  remainingValue: string;
  averageCost: string;
};
export type Result = {
  rows: Row[];
  total: number;
  nextOffset: number | null;
  asOf: string;
  summary: {
    receivingQuantity: number;
    availableQuantity: number;
    inTransitQuantity: number;
    inTransitValue: string;
    soldQuantity: number;
    discardedQuantity: number;
    remainingQuantity: number;
    remainingValue: string;
    receivingValue: string;
    availableValue: string;
    soldValue: string;
    discardedValue: string;
  };
  facets: Record<"category" | "brand" | "size" | "color", string[]>;
};
export const LOCATION_PAGE_SIZE = 50;
const resultRows = (result: Result) => result.rows;
const resultRowKey = (row: Row) => row.key;
const mergeResultRows = (first: Result, rows: Row[], last: Result): Result => ({
  ...first,
  rows,
  nextOffset: last.nextOffset,
});
type SackOption = { id: number; reference: string; code: string; supplierId: number };
export const url = "/api/retail/sack-location-inventory";
const defaults = (locationId = "", reference = ""): Filters => ({
  sackId: "",
  sackIds: "",
  sackReference: reference,
  locationId,
  supplierId: "",
  search: "",
  status: "remaining",
  category: "",
  brand: "",
  size: "",
  color: "",
});
export type InventoryProps = {
  companyId: number;
  locations: Location[];
  initialLocation?: string;
  initialReference?: string;
  onBack: () => void;
};
export function useLocationInventory({
  companyId,
  locations,
  initialLocation = "",
  initialReference = "",
  onBack,
}: InventoryProps) {
  const { intake: active, offload: canOffload } = useSackOperatorAccess(companyId);
  const excelAccess = useCan("retail.stock_items", "export", { featureKey: "exp_excel", legacyAllowed: active });
  const form = useLocationFilters(initialLocation, initialReference);
  const { draft, filters } = form;
  const [selectedSacks, setSelectedSacks] = useState<number[]>([]);
  const [offloadIds, setOffloadIds] = useState<number[]>([]);
  const applied = new URLSearchParams({ companyId: String(companyId) });
  for (const [k, v] of Object.entries(filters)) if (v.trim()) applied.set(k, v.trim());
  const draftIds = draft.sackIds ? draft.sackIds.split(",") : draft.sackId ? [draft.sackId] : [];
  const { inventory, suppliers, options } = useInventoryQueries(companyId, active, applied, form);
  const locationName = (id: number) =>
    locations.find((l) => l.id === id)?.name ?? retailText("retail.historicalLocation", { id });
  const supplierName = (id: number) => {
    const s = suppliers.data?.find((s) => s.id === id);
    return s?.legalName || s?.name || s?.code || `Supplier #${id}`;
  };
  const data = inventory.data;
  const summary = data?.summary;
  const pageReceivingIds = [
    ...new Set(
      (data?.rows ?? []).filter((r) => r.status === "receiving" && r.remainingQuantity > 0).map((r) => r.sackId)
    ),
  ];
  const toggleSack = (id: number) =>
    setSelectedSacks((p) => (p.includes(id) ? p.filter((n) => n !== id) : p.length < 50 ? [...p, id] : p));
  const changed = JSON.stringify(draft) !== JSON.stringify(filters);
  return {
    companyId,
    locations,
    onBack,
    active,
    canOffload,
    excelAccess,
    ...form,
    selectedSacks,
    setSelectedSacks,
    offloadIds,
    setOffloadIds,
    applied,
    draftIds,
    inventory,
    options,
    suppliers,
    locationName,
    supplierName,
    ...filterActions(form, () => setSelectedSacks([])),
    data,
    summary,
    pageReceivingIds,
    toggleSack,
    changed,
  };
}
export type LocationInventoryView = ReturnType<typeof useLocationInventory>;

function useInventoryQueries(
  companyId: number,
  active: boolean,
  applied: URLSearchParams,
  form: ReturnType<typeof useLocationFilters>
) {
  const { page, setPage, optionSearch, optionOffset } = form;
  const inventory = useLoadedPages({
    page,
    onPageChange: setPage,
    scope: applied.toString(),
    rowsOf: resultRows,
    rowKey: resultRowKey,
    merge: mergeResultRows,
    pageQuery: (requestedPage) => {
      const parameters = new URLSearchParams(applied);
      parameters.set("offset", String((requestedPage - 1) * LOCATION_PAGE_SIZE));
      parameters.set("limit", String(LOCATION_PAGE_SIZE));
      return {
        queryKey: ["retail-sack-location-inventory", companyId, parameters.toString()],
        queryFn: ({ signal }): Promise<Result> => getJson(url + "?" + parameters.toString(), signal),
        enabled: active,
        retry: false,
        staleTime: 0,
      };
    },
  });
  const options = useQuery<{ rows: SackOption[]; nextOffset: number | null }>({
    queryKey: ["retail-sack-location-options", companyId, optionSearch, optionOffset],
    queryFn: ({ signal }) =>
      getJson(
        url +
          "/options?" +
          new URLSearchParams({
            companyId: String(companyId),
            search: optionSearch,
            offset: String(optionOffset),
            limit: "50",
          }),
        signal
      ),
    enabled: active,
    retry: false,
  });
  const suppliers = useQuery<SupplierOption[]>({
    queryKey: ["retail-supplier-import-suppliers", companyId],
    queryFn: ({ signal }) => getJson(API.suppliers.list.path, signal),
    enabled: active,
  });

  return { inventory, suppliers, options };
}

function useLocationFilters(initialLocation: string, initialReference: string) {
  const [sackLabels, setSackLabels] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState(() => defaults(initialLocation, initialReference));
  const [filters, setFilters] = useState(() => defaults(initialLocation, initialReference));
  const [page, setPage] = useState(1);
  const [optionSearch, setOptionSearch] = useState("");
  const [optionOffset, setOptionOffset] = useState(0);
  const set = (patch: Partial<Filters>) => setDraft((previous) => ({ ...previous, ...patch }));

  return {
    sackLabels,
    setSackLabels,
    draft,
    setDraft,
    filters,
    setFilters,
    page,
    setPage,
    optionSearch,
    setOptionSearch,
    optionOffset,
    setOptionOffset,
    set,
  };
}

function filterActions(form: ReturnType<typeof useLocationFilters>, resetSelection: () => void) {
  const { draft, filters, setPage, setFilters, setDraft } = form;
  function applyFilters(next: Filters) {
    resetSelection();
    setPage(1);
    setFilters(next);
  }
  function replaceFilters(next: Filters) {
    setDraft(next);
    applyFilters(next);
  }
  function apply() {
    applyFilters({ ...draft, sackReference: draft.sackReference.trim(), search: draft.search.trim() });
  }
  function clear() {
    replaceFilters(defaults());
  }
  function showSack(sackId: number) {
    replaceFilters({ ...filters, sackId: String(sackId), sackIds: "", sackReference: "", status: "all" });
  }

  return { apply, clear, showSack };
}
