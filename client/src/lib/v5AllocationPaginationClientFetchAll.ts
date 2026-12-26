// Extracted from ./v5AllocationPaginationClient.ts
import { ENDPOINT, MAX_ACTION_LIMIT, type V5AllocationData } from "./v5AllocationPaginationClientTypes";
import { shellText } from "@/i18n/catalog/shell";

function buildActionUrl(baseParams: URLSearchParams, page: number): string {
  const params = new URLSearchParams(baseParams);
  params.set("fullAction", "1");
  params.set("pagination", "1");
  params.set("page", String(page));
  params.set("limit", String(MAX_ACTION_LIMIT));
  return `${ENDPOINT}?${params.toString()}`;
}

/**
 * Fetches every server page for explicit full-data actions such as export and
 * proforma drawers. Normal table browsing must never call this helper.
 */
export async function fetchAllV5AllocationData(baseParams = new URLSearchParams()): Promise<V5AllocationData> {
  const options: RequestInit = {
    credentials: "include",
    ...(baseParams.get("includeCurrentStock") === "1" ? { cache: "no-store" as const } : {}),
  };
  const firstResponse = await fetch(buildActionUrl(baseParams, 1), options);
  if (!firstResponse.ok) {
    const body = await firstResponse.json().catch(() => ({}));
    throw new Error(body?.message || "Failed to load complete stock allocation data");
  }

  const first = (await firstResponse.json()) as V5AllocationData;
  const rows = Array.isArray(first.rows) ? [...first.rows] : [];
  const productNames = { ...(first.productNames || {}) };
  const totalPages = Math.max(1, Number(first.totalPages || 1));

  for (let page = 2; page <= totalPages; page += 1) {
    const response = await fetch(buildActionUrl(baseParams, page), options);
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body?.message || shellText("shell.failedToLoadStock", { page }));
    }
    const data = (await response.json()) as V5AllocationData;
    if (Array.isArray(data.rows)) rows.push(...data.rows);
    Object.assign(productNames, data.productNames || {});
  }

  return {
    ...first,
    rows,
    productNames,
    total: rows.length,
    page: 1,
    limit: rows.length,
    totalPages: rows.length > 0 ? 1 : 0,
    hasNextPage: false,
    hasPreviousPage: false,
  };
}
