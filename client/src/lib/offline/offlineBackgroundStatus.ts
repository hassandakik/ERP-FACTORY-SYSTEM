import { captureCompanyReadSnapshot } from "../companyCacheScope";
import { getAppDate } from "../queryClientGetAppDate";
import { validateOfflineRecipe, type OfflineReadRecipe } from "./offlineBackgroundCatalog";
import { type OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import {
  pageReadContext,
  mayCapturePage,
  savePageResponse,
  discardPageResponse,
  listOfflineRefreshRecipes,
} from "./offlinePageSnapshots";
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";
import { type Seeds, type ActivePreparation } from "./offlineBackgroundPreparation";
import { panelsText } from "@/i18n/catalog/panels";

export const BACKGROUND_STATUS_EVENT = "erp:offline-background-status";
export const BACKGROUND_REFRESH_EVENT = "erp:offline-background-refresh";
export const BACKGROUND_PREFERENCE_EVENT = "erp:offline-background-preference";
export const PERIOD = 30 * 60 * 1000;
export const FAILURE_DELAY = 5 * 60 * 1000;
export const MIN_START_GAP = 60 * 1000;
export const MAX_RUN = 5 * 60 * 1000;
export const MAX_PAGE_REQUESTS = 50;

export interface OfflineBackgroundStatus {
  companyId: number;
  userId: string;
  state: "waiting" | "paused" | "refreshing" | "ready" | "partial";
  completed: number;
  total: number;
  lastUpdatedAt: number | null;
  detail: string;
}
let status: OfflineBackgroundStatus | null = null;
export function getOfflineBackgroundStatus(): OfflineBackgroundStatus | null {
  return status;
}

export function publish(value: OfflineBackgroundStatus | null) {
  status = value;
  window.dispatchEvent(new Event(BACKGROUND_STATUS_EVENT));
}

export function preferenceKey(actor: OfflineReadActor) {
  return "erp:offline-auto:" + JSON.stringify([actor.companyId, actor.userId]);
}
export function isOfflineAutoPreparationEnabled(actor: OfflineReadActor): boolean {
  try {
    return localStorage.getItem(preferenceKey(actor)) !== "off";
  } catch {
    return false;
  }
}
export function setOfflineAutoPreparationEnabled(actor: OfflineReadActor, enabled: boolean): void {
  try {
    localStorage.setItem(preferenceKey(actor), enabled ? "on" : "off");
  } catch {
    return;
  }
  window.dispatchEvent(new Event(BACKGROUND_PREFERENCE_EVENT));
}

function seedRecipe(page: string, url: string): OfflineReadRecipe {
  // The normal ERP/POS readers use the exact no-variant representation.
  // Adding x-client-date here produced encrypted rows that those readers must
  // (correctly) reject as a different representation. Factory requests have
  // an explicit page contract and retain their business-date header.
  const headers: [string, string][] = [];
  if (page.startsWith("/factory/"))
    headers.push(["x-client-date", getAppDate()], ["x-app-mode", "factory"], ["x-factory-page", page]);
  return { page, url, headers };
}

export async function collectRefreshRecipes(
  seeds: Seeds,
  company: ReturnType<typeof captureCompanyReadSnapshot>,
  signal: AbortSignal
) {
  // Prefer reviewed default screen requests, then previously seen exact
  // date/filter variants that pass the same catalog's validation.
  const recipes = seeds.map((seed) => seedRecipe(seed.page, seed.url));
  const anchor = pageReadContext(OFFLINE_API.inventory, { signal: signal }, company);
  if (anchor) {
    for (const raw of await listOfflineRefreshRecipes(anchor)) {
      const recipe = validateOfflineRecipe(raw, seeds);
      if (recipe && !recipe.headers.some(([k, v]) => k === "x-client-date" && v !== getAppDate())) recipes.push(recipe);
    }
  }
  const unique = new Map<string, OfflineReadRecipe>();
  for (const recipe of recipes) {
    const headers = new Headers(recipe.headers);
    const key = JSON.stringify([recipe.page, recipe.url, Array.from(headers.entries())]);
    if (!unique.has(key)) unique.set(key, recipe);
  }
  return unique;
}

export async function downloadPreparedPages({
  work,
  company,
  transport,
  abort,
  current,
  notify,
  progress,
}: ActivePreparation & { work: OfflineReadRecipe[] }) {
  for (const recipe of work) {
    if (!current()) {
      progress.partial = true;
      break;
    }
    const headers = new Headers(recipe.headers);
    const context = pageReadContext(recipe.url, { headers, signal: abort.signal }, company, recipe.page);
    if (!context || !mayCapturePage(context)) {
      progress.partial = true;
      break;
    }
    headers.set("X-ERP-Offline-Read", "1");
    notify("refreshing", panelsText("panels.downloadingAuthorizedScreenDat"), progress.completed, progress.total);
    try {
      const response = await transport(recipe.url, {
        method: "GET",
        headers,
        credentials: "include",
        redirect: "error",
        cache: "no-store",
        signal: abort.signal,
      });
      if (!current()) {
        void response.body?.cancel().catch(() => undefined);
        progress.partial = true;
        break;
      }
      await savePreparedPage(context, response, progress);
    } catch {
      progress.partial = true;
      if (abort.signal.aborted) break;
    }
  }
}

async function savePreparedPage(
  context: NonNullable<ReturnType<typeof pageReadContext>>,
  response: Response,
  progress: ActivePreparation["progress"]
) {
  if (response.status === 401 || response.status === 403 || response.status === 404 || response.status === 410) {
    await discardPageResponse(context, response.status === 401 || response.status === 403);
    void response.body?.cancel().catch(() => undefined);
    progress.partial = true;
  } else if (await savePageResponse(context, response)) {
    progress.completed++;
  } else {
    progress.partial = true;
  }
}
