import type { CompanyType } from "@/contracts/sessionContracts";
import { offlineError } from "./offlineError";
import { mergeOfflinePages, normalizeOfflineReadUrl, readPaginationPlan } from "./offlineReadPolicy";
export function selectOfflinePrepPacks(companyType: CompanyType): string[] {
  switch (companyType) {
    case "erp":
      return ["shared", "erp"];
    case "factory":
    case "factory_v2":
      return ["shared", "erp", "factory"];
    case "retail":
      return ["shared", "pos"];
    case "properties":
      return ["shared"];
    default:
      return [];
  }
}

/** Download every page, or refuse to promote an incomplete snapshot. */
export async function downloadCompleteOfflineDataset(url: string, transport: typeof fetch = fetch): Promise<string> {
  if (normalizeOfflineReadUrl(url) !== url) throw offlineError("OFFLINE_PREP_URL_UNSUPPORTED");
  const getPage = async (pageUrl: string): Promise<{ payload: unknown; headers: Headers }> => {
    const result = await transport(pageUrl, { credentials: "include", cache: "no-store" });
    if (!result.ok) {
      void result.body?.cancel().catch(() => undefined);
      throw offlineError(`OFFLINE_PREP_HTTP_${result.status}`);
    }
    if (result.headers.has("X-ERP-Offline-Snapshot") || result.redirected) {
      throw offlineError("OFFLINE_PREP_NOT_CONNECTED");
    }
    if (!(result.headers.get("content-type") ?? "").includes("json")) {
      throw offlineError("OFFLINE_PREP_EXPECTED_JSON");
    }
    const payload: unknown = await result.json();
    if (payload && typeof payload === "object" && "offline" in payload && payload.offline === true) {
      throw offlineError("OFFLINE_PREP_NOT_CONNECTED");
    }
    return { payload, headers: result.headers };
  };

  const first = await getPage(url);
  const plan = readPaginationPlan(first.payload, first.headers);
  const revision = first.headers.get("X-ERP-Offline-Dataset-Revision")?.trim() ?? "";
  if (plan.totalPages > 1 && !revision) throw offlineError("OFFLINE_PAGINATION_REVISION_REQUIRED");
  const pages: unknown[] = [first.payload];
  for (let page = 2; page <= plan.totalPages; page++) {
    const separator = url.includes("?") ? "&" : "?";
    const paging =
      plan.field === "data" ? `page=${page}&pageSize=${plan.pageSize}` : `page=${page}&limit=${plan.pageSize}`;
    const next = await getPage(`${url}${separator}${paging}`);
    const nextPlan = readPaginationPlan(next.payload, next.headers);
    if (next.headers.get("X-ERP-Offline-Dataset-Revision")?.trim() !== revision) {
      throw offlineError("OFFLINE_PAGINATION_REVISION_CHANGED");
    }
    if (nextPlan.totalPages !== plan.totalPages || nextPlan.total !== plan.total || nextPlan.field !== plan.field)
      throw offlineError("OFFLINE_PAGINATION_CHANGED");
    pages.push(next.payload);
  }
  const complete = mergeOfflinePages(pages, plan);
  return JSON.stringify(complete);
}
