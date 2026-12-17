import type { CompanyType } from "@/contracts/sessionContracts";
import { SHOW_ENCRYPTED_OFFLINE_READS } from "../offlineReadFeature";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "../companyCacheScope";
import { getAppDate } from "../queryClientGetAppDate";
import { getOfflineBackgroundTransport } from "./offlineBackgroundTransport";
import {
  offlineSeedReads,
  summarizePreparedPageReads,
  validateOfflineRecipe,
  type OfflineReadRecipe,
} from "./offlineBackgroundCatalog";
import {
  getVerifiedOfflineReadScope,
  unlockedVault,
  isColdStartReadOnly,
  reverifyUnlockedOfflineScope,
  verificationVersion,
} from "./saveVerifiedOfflineReadBatch";
import { getOfflineReadGrant, type OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import {
  pageReadContext,
  mayCapturePage,
  savePageResponse,
  discardPageResponse,
  listOfflineRefreshRecipes,
} from "./offlinePageSnapshots";
import { refreshPreparedCore } from "./offlineCoreRefresh";
import { offlineApi } from "@/lib/api/offlineEndpoints";

export const BACKGROUND_STATUS_EVENT = "erp:offline-background-status";
export const BACKGROUND_REFRESH_EVENT = "erp:offline-background-refresh";
export const BACKGROUND_PREFERENCE_EVENT = "erp:offline-background-preference";
const PERIOD = 30 * 60 * 1000;
const FAILURE_DELAY = 5 * 60 * 1000;
const MIN_START_GAP = 60 * 1000;
const MAX_RUN = 5 * 60 * 1000;
const MAX_PAGE_REQUESTS = 50;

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

function publish(value: OfflineBackgroundStatus | null) {
  status = value;
  window.dispatchEvent(new Event(BACKGROUND_STATUS_EVENT));
}

function preferenceKey(actor: OfflineReadActor) {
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

const stopNothing = () => {
  /* Nothing was started, so there is nothing to stop. */
};

/** The scheduler is scoped to the current company, never switches the shared
 * session, and never stores a passphrase. Foreground/browser connectivity and
 * an unlocked, unexpired encrypted grant are mandatory. */
export function startOfflineBackgroundPreparation(
  actor: OfflineReadActor,
  type: CompanyType,
  role?: string | null
): () => void {
  if (!SHOW_ENCRYPTED_OFFLINE_READS) return stopNothing;
  let stopped = false,
    running = false,
    controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastStart = 0,
    lastUpdatedAt: number | null = null;
  const seeds = offlineSeedReads(type, role, getAppDate());
  const notify = (state: OfflineBackgroundStatus["state"], detail: string, completed = 0, total = 0) => {
    if (!stopped) publish({ ...actor, state, completed, total, lastUpdatedAt, detail });
  };
  const schedule = (delay: number) => {
    if (stopped) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void run();
    }, delay);
  };
  const cancel = () => {
    controller?.abort();
  };
  const foreground = () => navigator.onLine && document.visibilityState === "visible";
  const hasScope = () => {
    const verified = getVerifiedOfflineReadScope();
    return (
      verified?.companyId === actor.companyId &&
      verified.userId === actor.userId &&
      unlockedVault?.companyId === actor.companyId &&
      unlockedVault.userId === actor.userId &&
      !isColdStartReadOnly()
    );
  };
  async function run(force = false) {
    if (stopped || running) return;
    if (!isOfflineAutoPreparationEnabled(actor)) {
      notify("paused", "Automatic preparation paused.");
      return;
    }
    if (!foreground() || !hasScope()) {
      notify("waiting", "Connect and unlock this company's offline vault to refresh data.");
      schedule(FAILURE_DELAY);
      return;
    }
    if (!force && Date.now() - lastStart < MIN_START_GAP) {
      schedule(MIN_START_GAP - (Date.now() - lastStart));
      return;
    }
    const transport = getOfflineBackgroundTransport();
    if (!transport) {
      notify("waiting", "Live transport unavailable.");
      schedule(FAILURE_DELAY);
      return;
    }
    running = true;
    lastStart = Date.now();
    const abort = new AbortController();
    controller = abort;
    const timeout = setTimeout(() => abort.abort(), MAX_RUN);
    const company = captureCompanyReadSnapshot();
    const version = verificationVersion;
    const current = () => {
      try {
        assertCompanyReadSnapshot(company);
        return (
          !stopped &&
          !abort.signal.aborted &&
          foreground() &&
          hasScope() &&
          company.companyId === actor.companyId &&
          version === verificationVersion
        );
      } catch {
        return false;
      }
    };
    let completed = 0,
      total = 0,
      known = 0,
      partial = false;
    const execute = async () => {
      if (!current() || !(await reverifyUnlockedOfflineScope(actor, transport, abort.signal)) || !current()) {
        partial = true;
        return;
      }
      const grant = await getOfflineReadGrant(actor);
      if (!grant || grant.expiresAt <= Date.now() || grant.vaultSalt !== unlockedVault?.vault.salt) {
        partial = true;
        return;
      }
      notify("refreshing", "Updating prepared core data…");
      const core = await refreshPreparedCore(actor, company, transport, abort.signal, force);
      if (core === "revoked" || !current()) {
        partial = true;
        return;
      }
      if (core === "deferred") partial = true;
      // Prefer reviewed default screen requests, then previously seen exact
      // date/filter variants that pass the same catalog's validation.
      const recipes = seeds.map((seed) => seedRecipe(seed.page, seed.url));
      const anchor = pageReadContext(offlineApi.inventory, { signal: abort.signal }, company);
      if (anchor) {
        for (const raw of await listOfflineRefreshRecipes(anchor)) {
          const recipe = validateOfflineRecipe(raw, seeds);
          if (recipe && !recipe.headers.some(([k, v]) => k === "x-client-date" && v !== getAppDate()))
            recipes.push(recipe);
        }
      }
      const unique = new Map<string, OfflineReadRecipe>();
      for (const recipe of recipes) {
        const headers = new Headers(recipe.headers);
        const key = JSON.stringify([recipe.page, recipe.url, Array.from(headers.entries())]);
        if (!unique.has(key)) unique.set(key, recipe);
      }
      const work = [...unique.values()].slice(0, MAX_PAGE_REQUESTS);
      total = work.length;
      known = unique.size;
      for (const recipe of work) {
        if (!current()) {
          partial = true;
          break;
        }
        const headers = new Headers(recipe.headers);
        const context = pageReadContext(recipe.url, { headers, signal: abort.signal }, company, recipe.page);
        if (!context || !mayCapturePage(context)) {
          partial = true;
          break;
        }
        headers.set("X-ERP-Offline-Read", "1");
        notify("refreshing", "Downloading authorized screen data…", completed, total);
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
            partial = true;
            break;
          }
          if (
            response.status === 401 ||
            response.status === 403 ||
            response.status === 404 ||
            response.status === 410
          ) {
            await discardPageResponse(context, response.status === 401 || response.status === 403);
            void response.body?.cancel().catch(() => undefined);
            partial = true;
          } else if (await savePageResponse(context, response)) {
            completed++;
          } else {
            partial = true;
          }
        } catch {
          partial = true;
          if (abort.signal.aborted) break;
        }
      }
    };
    try {
      notify("refreshing", "Verifying online access…");
      if (navigator.locks?.request) {
        await navigator.locks.request(
          "erp-offline-preparation:" + JSON.stringify([actor.companyId, actor.userId]),
          { ifAvailable: true },
          async (lock) => {
            if (lock) await execute();
            else partial = true;
          }
        );
      } else {
        await execute();
      }
      if (!current()) partial = true;
      if (completed > 0) lastUpdatedAt = Date.now();
      const summary = summarizePreparedPageReads({ completed, attempted: total, known, partial });
      notify(summary.state, summary.detail, completed, known);
    } catch {
      partial = true;
      notify("partial", "Refresh interrupted; previous valid copies are retained.", completed, total);
    } finally {
      clearTimeout(timeout);
      if (controller === abort) controller = null;
      running = false;
      if (!stopped) schedule(partial ? FAILURE_DELAY : PERIOD);
    }
  }
  const wake = () => {
    if (!running) schedule(Math.max(1500, lastStart + PERIOD - Date.now()));
  };
  const reconnect = () => {
    if (!running) schedule(1500);
  };
  const refresh = () => {
    if (!running) {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      void run(true);
    }
  };
  const onVisibility = () => {
    if (!foreground()) cancel();
    else wake();
  };
  const onPreference = () => {
    if (!isOfflineAutoPreparationEnabled(actor)) {
      cancel();
      if (timer !== null) clearTimeout(timer);
      notify("paused", "Automatic preparation paused.");
    } else reconnect();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === preferenceKey(actor)) onPreference();
  };
  const onVaultState = () => {
    if (!hasScope()) cancel();
    else reconnect();
  };
  window.addEventListener("online", reconnect);
  window.addEventListener("offline", cancel);
  window.addEventListener("focus", wake);
  window.addEventListener("storage", onStorage);
  window.addEventListener("erp:offline-vault-state-changed", onVaultState);
  window.addEventListener(BACKGROUND_PREFERENCE_EVENT, onPreference);
  window.addEventListener(BACKGROUND_REFRESH_EVENT, refresh);
  document.addEventListener("visibilitychange", onVisibility);
  schedule(1500);
  return () => {
    stopped = true;
    cancel();
    if (timer !== null) clearTimeout(timer);
    window.removeEventListener("online", reconnect);
    window.removeEventListener("offline", cancel);
    window.removeEventListener("focus", wake);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("erp:offline-vault-state-changed", onVaultState);
    window.removeEventListener(BACKGROUND_PREFERENCE_EVENT, onPreference);
    window.removeEventListener(BACKGROUND_REFRESH_EVENT, refresh);
    document.removeEventListener("visibilitychange", onVisibility);
    publish(null);
  };
}
