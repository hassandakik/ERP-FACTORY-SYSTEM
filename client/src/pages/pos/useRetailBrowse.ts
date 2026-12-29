import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { readJson, type RetailPosItem } from "./retailPosTypes";

export const fields = ["category", "brand", "color", "size"] as const;
type Field = (typeof fields)[number];
type Filters = Partial<Record<Field, string>>;
type Facets = Partial<Record<Field, (string | null)[] | null>>;
interface Page {
  items: RetailPosItem[];
  facets?: Facets;
  more: boolean;
}
const limit = 60;

function queryPath(locationId: number | undefined, search: string, filters: Filters, page: number) {
  const params = new URLSearchParams({
    locationId: String(locationId),
    search,
    limit: String(limit),
    inStockOnly: "true",
    browse: "true",
    offset: String(page * limit),
  });
  for (const key of fields) if (filters[key]) params.set(key, filters[key]);
  if (!search && !page && !fields.some((k) => filters[k])) params.set("facets", "true");
  return erpEndpoints.posRetailItems + params;
}

async function loadPage(path: string): Promise<Page> {
  const result = await readJson<Page | RetailPosItem[]>(path);
  if (!Array.isArray(result)) return result;
  // Older servers return the first page as an array.
  const facets: Facets = {};
  for (const key of fields) facets[key] = Array.from(new Set(result.map((item) => item[key] ?? null)));
  return { items: result, facets, more: false };
}

export function useRetailBrowse(companyId: number | undefined, locationId: number | undefined, search: string) {
  const scope = JSON.stringify([companyId, locationId]);
  const [state, setState] = useState({ scope, search, filters: {} as Filters, page: 0 });
  const filters = state.scope === scope ? state.filters : {};
  const page = state.scope === scope && search === state.search ? state.page : 0;
  if (state.scope !== scope || state.search !== search) setState({ scope, search, filters, page });
  const key = (path: string) => ["retail-pos-items", companyId, locationId, path];
  const path = queryPath(locationId, search, filters, page);
  const enabled = Boolean(companyId && locationId);
  const query = useQuery({
    queryKey: key(path),
    queryFn: () => loadPage(path),
    enabled,
    placeholderData: (previous, old) =>
      old?.queryKey[1] === companyId && old?.queryKey[2] === locationId ? previous : undefined,
  });
  // Keep the location's filter options available even during a long filtered sale.
  const firstPath = queryPath(locationId, "", {}, 0);
  const { data: base } = useQuery({
    queryKey: key(firstPath),
    queryFn: () => loadPage(firstPath),
    enabled: enabled && path !== firstPath,
    staleTime: Infinity,
  });
  const browse = {
    filters,
    facets: base?.facets ?? query.data?.facets ?? {},
    page,
    more: !!query.data?.more,
    busy: query.isPlaceholderData,
    change: (filters: Filters) => setState({ scope, search, filters, page: 0 }),
    go: (page: number) => setState({ scope, search, filters, page }),
  };
  return {
    data: query.data?.items,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    browse,
  };
}
export type Browse = ReturnType<typeof useRetailBrowse>["browse"];
