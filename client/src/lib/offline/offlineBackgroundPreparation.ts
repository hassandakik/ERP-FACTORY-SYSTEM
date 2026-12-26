import type { CompanyType } from "@/contracts/sessionContracts";
import { SHOW_ENCRYPTED_OFFLINE_READS } from "../offlineReadFeature";
import { captureCompanyReadSnapshot, assertCompanyReadSnapshot } from "../companyCacheScope";
import { getAppDate } from "../queryClientGetAppDate";
import { getOfflineBackgroundTransport } from "./offlineBackgroundTransport";
import { offlineSeedReads, summarizePreparedPageReads } from "./offlineBackgroundCatalog";
import {
  getVerifiedOfflineReadScope,
  unlockedVault,
  isColdStartReadOnly,
  reverifyUnlockedOfflineScope,
  verificationVersion,
} from "./saveVerifiedOfflineReadBatch";
import { getOfflineReadGrant, type OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import { refreshPreparedCore } from "./offlineCoreRefresh";
import {
  BACKGROUND_REFRESH_EVENT,
  BACKGROUND_PREFERENCE_EVENT,
  PERIOD,
  FAILURE_DELAY,
  MIN_START_GAP,
  MAX_RUN,
  MAX_PAGE_REQUESTS,
  type OfflineBackgroundStatus,
  publish,
  preferenceKey,
  isOfflineAutoPreparationEnabled,
  collectRefreshRecipes,
  downloadPreparedPages,
} from "./offlineBackgroundStatus";
import { panelsText } from "@/i18n/catalog/panels";
export {
  BACKGROUND_STATUS_EVENT,
  BACKGROUND_REFRESH_EVENT,
  BACKGROUND_PREFERENCE_EVENT,
  type OfflineBackgroundStatus,
  getOfflineBackgroundStatus,
  isOfflineAutoPreparationEnabled,
  setOfflineAutoPreparationEnabled,
} from "./offlineBackgroundStatus";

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
      notify("paused", panelsText("panels.automaticPreparationPaused"));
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
export type Seeds = ReturnType<typeof offlineSeedReads>;
export type ActivePreparation = {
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
  const canRefresh = () => foreground() && hasScope();
  if (!isOfflineAutoPreparationEnabled(actor)) {
    notify("paused", panelsText("panels.automaticPreparationPaused"));
    return;
  }
  if (!canRefresh()) {
    notify("waiting", panelsText("panels.connectAndUnlockThis"));
    schedule(FAILURE_DELAY);
    return;
  }
  if (!force && Date.now() - scheduler.lastStart < MIN_START_GAP) {
    schedule(MIN_START_GAP - (Date.now() - scheduler.lastStart));
    return;
  }
  const transport = getOfflineBackgroundTransport();
  if (!transport) {
    notify("waiting", panelsText("panels.liveTransportUnavailable"));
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
        canRefresh() &&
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
    notify("refreshing", panelsText("panels.verifyingOnlineAccess"));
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
    notify("partial", panelsText("panels.refreshInterruptedPreviousVali"), progress.completed, progress.total);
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
  notify("refreshing", panelsText("panels.updatingPreparedCoreData"));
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
