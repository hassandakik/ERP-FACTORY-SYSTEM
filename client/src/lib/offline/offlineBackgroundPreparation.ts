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
import { OFFLINE_API } from "@/lib/api/offlineEndpoints";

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

/** The scheduler is scoped to the current company, never switches the shared
 * session, and never stores a passphrase. Foreground/browser connectivity and
 * an unlocked, unexpired encrypted grant are mandatory. */
export function startOfflineBackgroundPreparation(
  actor: OfflineReadActor,
  type: CompanyType,
  role?: string | null
): () => void {
  if (!SHOW_ENCRYPTED_OFFLINE_READS) return () => undefined;
  const scheduler: SchedulerState = {
    stopped: false,
    running: false,
    controller: null,
    lastStart: 0,
    lastUpdatedAt: null,
  };
  let timer: ReturnType<typeof setTimeout> | null = null;
  const seeds = offlineSeedReads(type, role, getAppDate());
  const notify = (state: OfflineBackgroundStatus["state"], detail: string, completed = 0, total = 0) => {
    if (!scheduler.stopped)
      publish({ ...actor, state, completed, total, lastUpdatedAt: scheduler.lastUpdatedAt, detail });
  };
  const schedule = (delay: number) => {
    if (scheduler.stopped) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void run();
    }, delay);
  };
  const cancel = () => {
    scheduler.controller?.abort();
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
  const run = (force = false) =>
    runBackgroundPreparation({ actor, seeds, scheduler, notify, schedule, foreground, hasScope }, force);
  const wake = () => {
    if (!scheduler.running) schedule(Math.max(1500, scheduler.lastStart + PERIOD - Date.now()));
  };
  const reconnect = () => {
    if (!scheduler.running) schedule(1500);
  };
  const refresh = () => {
    if (!scheduler.running) {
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
    scheduler.stopped = true;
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

type SchedulerState = {
  stopped: boolean;
  running: boolean;
  controller: AbortController | null;
  lastStart: number;
  lastUpdatedAt: number | null;
};
type Notify = (state: OfflineBackgroundStatus["state"], detail: string, completed?: number, total?: number) => void;
type Progress = { completed: number; total: number; known: number; partial: boolean };
type Seeds = ReturnType<typeof offlineSeedReads>;
type ActivePreparation = {
  company: ReturnType<typeof captureCompanyReadSnapshot>;
  transport: typeof fetch;
  abort: AbortController;
  current: () => boolean;
  notify: Notify;
  progress: Progress;
};

async function runBackgroundPreparation(
  {
    actor,
    seeds,
    scheduler,
    notify,
    schedule,
    foreground,
    hasScope,
  }: {
    actor: OfflineReadActor;
    seeds: Seeds;
    scheduler: SchedulerState;
    notify: Notify;
    schedule: (delay: number) => void;
    foreground: () => boolean;
    hasScope: () => boolean;
  },
  force: boolean
) {
  if (scheduler.stopped || scheduler.running) return;
  if (!isOfflineAutoPreparationEnabled(actor)) {
    notify("paused", "Automatic preparation paused.");
    return;
  }
  if (!foreground() || !hasScope()) {
    notify("waiting", "Connect and unlock this company's offline vault to refresh data.");
    schedule(FAILURE_DELAY);
    return;
  }
  if (!force && Date.now() - scheduler.lastStart < MIN_START_GAP) {
    schedule(MIN_START_GAP - (Date.now() - scheduler.lastStart));
    return;
  }
  const transport = getOfflineBackgroundTransport();
  if (!transport) {
    notify("waiting", "Live transport unavailable.");
    schedule(FAILURE_DELAY);
    return;
  }
  scheduler.running = true;
  scheduler.lastStart = Date.now();
  const abort = new AbortController();
  scheduler.controller = abort;
  const timeout = setTimeout(() => abort.abort(), MAX_RUN);
  const company = captureCompanyReadSnapshot();
  const version = verificationVersion;
  const current = () => {
    try {
      assertCompanyReadSnapshot(company);
      return (
        !scheduler.stopped &&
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
  const progress = { completed: 0, total: 0, known: 0, partial: false };
  const execute = () =>
    executeBackgroundPreparation({ actor, seeds, company, transport, abort, current, force, notify, progress });
  try {
    notify("refreshing", "Verifying online access…");
    if (navigator.locks?.request) {
      await navigator.locks.request(
        "erp-offline-preparation:" + JSON.stringify([actor.companyId, actor.userId]),
        { ifAvailable: true },
        async (lock) => {
          if (lock) await execute();
          else progress.partial = true;
        }
      );
    } else {
      await execute();
    }
    if (!current()) progress.partial = true;
    if (progress.completed > 0) scheduler.lastUpdatedAt = Date.now();
    const summary = summarizePreparedPageReads({
      completed: progress.completed,
      attempted: progress.total,
      known: progress.known,
      partial: progress.partial,
    });
    notify(summary.state, summary.detail, progress.completed, progress.known);
  } catch {
    progress.partial = true;
    notify("partial", "Refresh interrupted; previous valid copies are retained.", progress.completed, progress.total);
  } finally {
    clearTimeout(timeout);
    if (scheduler.controller === abort) scheduler.controller = null;
    scheduler.running = false;
    if (!scheduler.stopped) schedule(progress.partial ? FAILURE_DELAY : PERIOD);
  }
}

async function executeBackgroundPreparation({
  actor,
  seeds,
  company,
  transport,
  abort,
  current,
  force,
  notify,
  progress,
}: ActivePreparation & {
  actor: OfflineReadActor;
  seeds: Seeds;
  force: boolean;
}) {
  if (!current() || !(await reverifyUnlockedOfflineScope(actor, transport, abort.signal)) || !current()) {
    progress.partial = true;
    return;
  }
  const grant = await getOfflineReadGrant(actor);
  if (!grant || grant.expiresAt <= Date.now() || grant.vaultSalt !== unlockedVault?.vault.salt) {
    progress.partial = true;
    return;
  }
  notify("refreshing", "Updating prepared core data…");
  const core = await refreshPreparedCore(actor, company, transport, abort.signal, force);
  if (core === "revoked" || !current()) {
    progress.partial = true;
    return;
  }
  if (core === "deferred") progress.partial = true;
  const unique = await collectRefreshRecipes(seeds, company, abort.signal);
  const work = [...unique.values()].slice(0, MAX_PAGE_REQUESTS);
  progress.total = work.length;
  progress.known = unique.size;
  await downloadPreparedPages({ work, company, transport, abort, current, notify, progress });
}

async function collectRefreshRecipes(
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

async function downloadPreparedPages({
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
    notify("refreshing", "Downloading authorized screen data…", progress.completed, progress.total);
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
      if (response.status === 401 || response.status === 403 || response.status === 404 || response.status === 410) {
        await discardPageResponse(context, response.status === 401 || response.status === 403);
        void response.body?.cancel().catch(() => undefined);
        progress.partial = true;
      } else if (await savePageResponse(context, response)) {
        progress.completed++;
      } else {
        progress.partial = true;
      }
    } catch {
      progress.partial = true;
      if (abort.signal.aborted) break;
    }
  }
}
