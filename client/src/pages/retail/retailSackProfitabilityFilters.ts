export const profitFilterKeys = [
  "search",
  "supplierId",
  "locationId",
  "baleType",
  "baleTypeMissing",
  "articleCode",
  "category",
  "importFrom",
  "importTo",
  "offloadFrom",
  "offloadTo",
  "minQuantity",
  "maxQuantity",
  "minPrice",
  "maxPrice",
] as const;
export type ProfitFilterKey = (typeof profitFilterKeys)[number];
export type ProfitFilters = Record<ProfitFilterKey, string>;

export function readProfitFilters(
  params: URLSearchParams,
  assignedLocationId?: number | null,
): ProfitFilters {
  const result = {} as ProfitFilters;
  for (const key of profitFilterKeys) result[key] = params.get(key) ?? "";
  if (assignedLocationId) result.locationId = String(assignedLocationId);
  return result;
}
export function profitQuery(
  filters: ProfitFilters,
  sackId?: number,
  sackIds: number[] = [],
) {
  const query = new URLSearchParams();
  for (const key of profitFilterKeys)
    if (filters[key].trim()) query.set(key, filters[key].trim());
  if (sackId) query.set("sackId", String(sackId));
  else if (sackIds.length) query.set("sackIds", sackIds.join(","));
  return query;
}

export function profitHref(
  basePath: string,
  companyId: number,
  query = new URLSearchParams(),
) {
  const params = new URLSearchParams({
    sackReport: "profitability",
    reportCompany: String(companyId),
  });
  for (const [key, value] of query) params.set(key, value);
  return basePath + "?" + params.toString();
}

export function profitFilterError(filters: ProfitFilters) {
  if (
    filters.importFrom &&
    filters.importTo &&
    filters.importFrom > filters.importTo
  )
    return "The import end date must be on or after the start date.";
  if (
    filters.offloadFrom &&
    filters.offloadTo &&
    filters.offloadFrom > filters.offloadTo
  )
    return "The offload end date must be on or after the start date.";
  if (
    filters.minQuantity &&
    filters.maxQuantity &&
    Number(filters.minQuantity) > Number(filters.maxQuantity)
  )
    return "Maximum remaining quantity must be at least the minimum.";
  if (
    filters.minPrice &&
    filters.maxPrice &&
    Number(filters.minPrice) > Number(filters.maxPrice)
  )
    return "Maximum selling price must be at least the minimum.";
  return "";
}
