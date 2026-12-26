// Extracted from ./daybookPaginationClient.ts
import { assertCompanyReadSnapshot, captureCompanyReadSnapshot } from "./companyCacheScope";
import { type PaginationEnvelope } from "./progressivePagination";
import { API } from "@/lib/api/endpoints";
import { panelsText } from "@/i18n/catalog/panels";

export const ENDPOINT = API.factory.daybook.path;

const MAX_ACTION_LIMIT = 250;

export interface PaginatedDaybookEntry {
  id: number;
  companyId: number;
  txDate: string;
  txType: string;
  referenceId: number | null;
  referenceTable: string | null;
  description: string;
  metaJson: string | null;
  currencyCode: string;
  amountCurrency: string;
  fxRateToUsd: string;
  amountUsd: string;
  optional?: boolean;
  createdAt: string;
  createdBy: number | null;
  voucherNumber?: string;
  effectiveDate?: string | null;
}

/**
 * The envelope as it actually arrives. Every field is optional because the
 * endpoint also answers unpaginated callers and older deployments omit the
 * counts; declaring them required made the interceptor read metadata that is
 * not guaranteed to be there.
 */
export interface DaybookPage extends PaginationEnvelope {
  items?: PaginatedDaybookEntry[] | null;
  hasNextPage?: boolean | null;
  hasPreviousPage?: boolean | null;
}

export interface PaginationMeta {
  key: string;
  page: number;
  limit: number;
  /** Null when the server did not report a row count for this filter. */
  total: number | null;
  /** Null when the server did not report a page count for this filter. */
  totalPages: number | null;
  loadedCount: number;
}

function actionUrl(baseParams: URLSearchParams, page: number): string {
  const params = new URLSearchParams(baseParams);
  params.set("fullAction", "1");
  params.set("pagination", "1");
  params.set("page", String(page));
  params.set("limit", String(MAX_ACTION_LIMIT));
  return `${ENDPOINT}?${params.toString()}`;
}

/** Loads every server-filtered row before returning it to Daybook or an export. */
// prettier-ignore
export async function fetchAllDaybookEntries(
  baseParams: URLSearchParams,
  signal?: AbortSignal
): Promise<PaginatedDaybookEntry[]> {
  const scope = captureCompanyReadSnapshot();
  assertCompanyReadSnapshot(scope);
  const fetchOptions: RequestInit = signal ? { credentials: "include", signal } : { credentials: "include" };
  const firstResponse = await fetch(actionUrl(baseParams, 1), fetchOptions);
  if (!firstResponse.ok) {
    const body = await firstResponse.json().catch(() => ({}));
    throw new Error(body?.message || "Failed to load complete daybook data");
  }

  const first = (await firstResponse.json()) as DaybookPage;
  if (!Array.isArray(first.items)) throw new Error("Incomplete daybook response: first page is missing");
  const entries = [...first.items];
  const totalPages = Math.max(1, Number(first.totalPages || 1));
  const expectedTotal = typeof first.total === "number" && Number.isFinite(first.total) ? first.total : null;

  for (let page = 2; page <= totalPages; page += 1) {
    assertCompanyReadSnapshot(scope);
    const response = await fetch(actionUrl(baseParams, page), fetchOptions);
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body?.message || panelsText("panels.failedToLoadDaybook", { page }));
    }
    const data = (await response.json()) as DaybookPage;
    if (!Array.isArray(data.items) || (data.page != null && data.page !== page)) {
      throw new Error(panelsText("panels.incompleteDaybookResponseOn", { page }));
    }
    if (expectedTotal !== null && data.total !== expectedTotal) {
      throw new Error("Daybook changed while loading; refresh to get a consistent list");
    }
    entries.push(...data.items);
  }

  // Never render an incomplete list or duplicate rows as if all entries were present.
  if (expectedTotal !== null &&
      (entries.length !== expectedTotal || new Set(entries.map((entry) => entry.id)).size !== expectedTotal)) {
    throw new Error("Daybook changed while loading; refresh to get a consistent list");
  }

  assertCompanyReadSnapshot(scope);
  return entries;
}
