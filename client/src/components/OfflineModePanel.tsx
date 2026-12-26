/**
 * Standalone browser offline mode (Phase 16): the person's view of what this
 * laptop saved offline, and the controls for it.
 *
 * - connection state and counters (saved locally, waiting, synced, needing a
 *   decision);
 * - sync now, pause and resume delivery;
 * - each record with its status and, when the cloud disagreed, why: try again,
 *   apply anyway (Admin/Developer, overridable codes only; the cloud checks
 *   both again), or discard;
 * - storage used, removing synced records, a recovery copy of unsynced entries;
 * - what works offline and what needs a connection, with the reason.
 *
 * Nothing here can bypass the server: every action is re-checked by the cloud.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConnectivity } from "@/contexts/ConnectivityContext";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { applicationEnglishTranslations, type ApplicationTranslationKey } from "@/i18n/applicationTranslations";
import { queryClient } from "@/lib/queryClient";
import type { BrowserOperationRecord } from "@/lib/db";
import {
  browserOperationStatus,
  exportUnsyncedBrowserOperations,
  listBrowserOperations,
  type BrowserActor,
  type BrowserOperationStatus,
} from "@/lib/offline/browserOutbox";
import { isBrowserSyncPaused } from "@/lib/offline/browserSync";
import { isVerifiedOfflineReadVaultUnlocked } from "@/lib/offline/offlineReadCache";
import { isSameOfflineReadActor } from "@/lib/offline/offlineReadScopeChecks";
import { verifiedBrowserActor, requireBrowserKindAccess } from "@/lib/offline/browserTransactionScope";
import { browserReason, browserText } from "@/lib/offline/browserTransactionMessages";
import { verificationVersion, unlockedVault } from "@/lib/offline/saveVerifiedOfflineReadBatch";
import { OfflineModePanelView } from "./OfflineModePanelView";
import { API } from "@/lib/api/endpoints";
import { confirmAction } from "@/components/ConfirmHost";
import { offlineError } from "@/lib/offline/offlineError";
import { getAppDate } from "@/lib/queryClientGetAppDate";

const REVIEWER_ROLES = new Set(["Admin", "Developer"]);

/** The signed-in user and selected company this tab knows (the cloud re-checks before sending). */
function currentActor(): BrowserActor | null {
  return verifiedBrowserActor(queryClient.getQueryData([API.auth.me.path]));
}

function currentRole(): string {
  const me = queryClient.getQueryData<{ role?: string | null; currentRole?: string | null }>([API.auth.me.path]);
  return String(me?.currentRole ?? me?.role ?? "");
}

/** What this laptop holds for the signed-in person, read again whenever the vault or a sync changes. */
function useOfflineOperationRecords(setNotice: (notice: string | null) => void) {
  const [actor, setActor] = useState<BrowserActor | null>(() => currentActor());
  const [records, setRecords] = useState<BrowserOperationRecord[]>([]);
  const [paused, setPaused] = useState(false);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const sequence = useRef(0);
  const invalidateRefresh = useCallback(() => {
    sequence.current++;
  }, []);

  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    const scope = currentActor();
    const generation = verificationVersion;
    if (!scope) {
      setActor(null);
      setRecords([]);
      setNotice(null);
      return;
    }
    const rows = await listBrowserOperations(scope).catch(() => null);
    if (request !== sequence.current) return;
    if (!rows || generation !== verificationVersion || !isSameOfflineReadActor(currentActor(), scope)) {
      setActor(null);
      setRecords([]);
      return;
    }
    setActor(scope);
    setPaused(isBrowserSyncPaused(scope));
    setRecords(rows);
    try {
      const estimate = await navigator.storage?.estimate?.();
      if (estimate) setStorage({ usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 });
    } catch {
      setStorage(null);
    }
  }, [setNotice]);

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    const timer = window.setInterval(onChange, 15_000);
    window.addEventListener("erp:offline-vault-state-changed", onChange);
    window.addEventListener("erp:offline-read-scope-verified", onChange);
    window.addEventListener("erp:offline-cold-start-changed", onChange);
    window.addEventListener("erp:browser-sync-changed", onChange);
    window.addEventListener("erp:sync", onChange);
    return () => {
      invalidateRefresh();
      window.clearInterval(timer);
      window.removeEventListener("erp:offline-vault-state-changed", onChange);
      window.removeEventListener("erp:offline-read-scope-verified", onChange);
      window.removeEventListener("erp:offline-cold-start-changed", onChange);
      window.removeEventListener("erp:browser-sync-changed", onChange);
      window.removeEventListener("erp:sync", onChange);
    };
  }, [refresh, invalidateRefresh]);

  return { actor, records, paused, storage, refresh };
}

export function OfflineModePanel() {
  const { isOnline, refreshCounts } = useConnectivity();
  const language = useOptionalApplicationLanguage();
  const t = useCallback(
    (key: ApplicationTranslationKey) => (language?.t ? language.t(key) : applicationEnglishTranslations[key]),
    [language]
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const reviewer = REVIEWER_ROLES.has(currentRole());
  const working = useRef(false);
  const { actor, records, paused, storage, refresh } = useOfflineOperationRecords(setNotice);

  const counts = useMemo(() => {
    const result: Record<BrowserOperationStatus, number> = {
      "saved-locally": 0,
      "pending-sync": 0,
      synced: 0,
      failed: 0,
      discarded: 0,
    };
    for (const record of records) result[browserOperationStatus(record.state)] += 1;
    return result;
  }, [records]);

  const act = async (work: () => Promise<unknown>) => {
    if (working.current || !actor || !isSameOfflineReadActor(currentActor(), actor)) return;
    working.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await work();
    } catch (error) {
      setNotice(browserReason(error instanceof Error ? error.message : undefined) ?? browserText("review"));
    } finally {
      await Promise.allSettled([refresh(), refreshCounts()]);
      working.current = false;
      setBusy(false);
    }
  };

  const kindTitle = (kind: string): string => {
    const key = `offlineMode.kind.${kind}` as ApplicationTranslationKey;
    return key in applicationEnglishTranslations ? t(key) : kind;
  };

  const explain = (record: BrowserOperationRecord): string | null => {
    const code = record.conflictCode ?? record.lastError;
    if (!code || record.state === "synced") return null;
    const reason = browserReason(code);
    if (reason) return reason;
    const key = `offlineMode.code.${code}` as ApplicationTranslationKey;
    return key in applicationEnglishTranslations
      ? t(key)
      : record.state === "needs_review"
        ? browserText("review")
        : record.state === "conflict" || record.state === "rejected"
          ? t("offlineMode.code.unknown")
          : null;
  };

  return (
    <OfflineModePanelView
      t={t}
      isOnline={isOnline}
      paused={paused}
      actor={actor}
      counts={counts}
      busy={busy}
      act={act}
      notice={notice}
      records={records}
      explain={explain}
      kindTitle={kindTitle}
      reviewer={reviewer}
      setNotice={setNotice}
      storage={storage}
      download={() => act(() => downloadPending(actor))}
    />
  );
}

function downloadEntries(rows: Awaited<ReturnType<typeof exportUnsyncedBrowserOperations>>) {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), entries: rows }, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `offline-entries-${getAppDate()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

async function downloadPending(actor: BrowserActor | null) {
  if (!actor) return;
  const generation = verificationVersion;
  const vault = unlockedVault;
  const valid = () =>
    generation === verificationVersion &&
    vault === unlockedVault &&
    isSameOfflineReadActor(currentActor(), actor) &&
    isVerifiedOfflineReadVaultUnlocked(actor);
  const assertExportScope = () => {
    if (!valid()) throw offlineError("OFFLINE_SCOPE_MISMATCH");
  };
  if (!valid()) throw offlineError("OFFLINE_ACTOR_NOT_PREPARED");
  if (!(await confirmAction({ title: browserText("export") }))) return;
  assertExportScope();
  const rows = await exportUnsyncedBrowserOperations(actor);
  assertExportScope();
  for (const row of rows) requireBrowserKindAccess(actor, row.kind, row.input);
  downloadEntries(rows);
}
