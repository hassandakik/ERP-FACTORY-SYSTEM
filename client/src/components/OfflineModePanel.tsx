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
import { useCallback, useEffect, useMemo, useState } from "react";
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
import { getVerifiedOfflineReadScope } from "@/lib/offline/offlineReadCache";
import { OfflineModePanelView } from "./OfflineModePanelView";
import { API } from "@/lib/api/endpoints";

const REVIEWER_ROLES = new Set(["Admin", "Developer"]);

/** The signed-in user and selected company this tab knows (the cloud re-checks before sending). */
function currentActor(): BrowserActor | null {
  const scope = getVerifiedOfflineReadScope();
  if (scope) return scope;
  const user = queryClient.getQueryData<{ id?: string | number }>([API.auth.me.path]);
  let companyId: number;
  try {
    companyId = Number(localStorage.getItem("selectedCompanyId"));
  } catch {
    companyId = NaN;
  }
  return user?.id && Number.isSafeInteger(companyId) && companyId > 0 ? { companyId, userId: String(user.id) } : null;
}

function currentRole(): string {
  const me = queryClient.getQueryData<{ role?: string | null; currentRole?: string | null }>([API.auth.me.path]);
  return String(me?.currentRole ?? me?.role ?? "");
}

export function OfflineModePanel() {
  const { isOnline, refreshCounts } = useConnectivity();
  const language = useOptionalApplicationLanguage();
  const t = useCallback(
    (key: ApplicationTranslationKey) => (language?.t ? language.t(key) : applicationEnglishTranslations[key]),
    [language]
  );
  const [actor, setActor] = useState<BrowserActor | null>(() => currentActor());
  const [records, setRecords] = useState<BrowserOperationRecord[]>([]);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const reviewer = REVIEWER_ROLES.has(currentRole());

  const refresh = useCallback(async () => {
    const scope = currentActor();
    setActor(scope);
    if (!scope) {
      setRecords([]);
      return;
    }
    setPaused(isBrowserSyncPaused(scope));
    setRecords(await listBrowserOperations(scope));
    try {
      const estimate = await navigator.storage?.estimate?.();
      if (estimate) setStorage({ usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 });
    } catch {
      setStorage(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    window.addEventListener("erp:browser-sync-changed", onChange);
    window.addEventListener("erp:sync", onChange);
    return () => {
      window.removeEventListener("erp:browser-sync-changed", onChange);
      window.removeEventListener("erp:sync", onChange);
    };
  }, [refresh]);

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
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await work();
    } finally {
      await refresh();
      await refreshCounts();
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
    const key = `offlineMode.code.${code}` as ApplicationTranslationKey;
    return key in applicationEnglishTranslations
      ? t(key)
      : record.state === "conflict" || record.state === "rejected"
        ? t("offlineMode.code.unknown")
        : null;
  };

  const download = async () => {
    if (!actor) return;
    const rows = await exportUnsyncedBrowserOperations(actor);
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), entries: rows }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `offline-entries-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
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
      download={download}
    />
  );
}
