// Extracted from ./OfflineModePanel.tsx
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useState } from "react";
import { browserText } from "@/lib/offline/browserTransactionMessages";
import { Pause, Play, RefreshCw, WifiOff, Wifi } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type ApplicationTranslationKey } from "@/i18n/applicationTranslations";
import { runSync } from "@/lib/syncEngine";
import type { BrowserOperationRecord } from "@/lib/db";
import { type BrowserActor, type BrowserOperationStatus } from "@/lib/offline/browserOutbox";
import { setBrowserSyncPaused } from "@/lib/offline/browserSync";
import type { Dispatch } from "react";
import {
  OfflineCoverageList,
  OfflineRecordItem,
  OfflineStorageTools,
  STATUS_KEY,
  STATUS_STYLE,
} from "./OfflineModePanelRecords";
import type { SetStateAction } from "react";

interface OfflineModePanelViewProps {
  t: (key: ApplicationTranslationKey) => string;
  isOnline: boolean;
  paused: boolean;
  actor: BrowserActor | null;
  counts: Record<BrowserOperationStatus, number>;
  busy: boolean;
  act: (work: () => Promise<unknown>) => Promise<void>;
  notice: string | null;
  records: BrowserOperationRecord[];
  explain: (record: BrowserOperationRecord) => string | null;
  kindTitle: (kind: string) => string;
  reviewer: boolean;
  setNotice: Dispatch<SetStateAction<string | null>>;
  storage: { usage: number; quota: number } | null;
  download: () => Promise<void>;
}

function OfflinePanelHeader({ t, isOnline, paused }: Pick<OfflineModePanelViewProps, "t" | "isOnline" | "paused">) {
  return (
    <div className="space-y-1">
      <h3 className="text-sm font-semibold flex items-center gap-2">
        {isOnline ? (
          <Wifi className="h-4 w-4 text-success-soft-foreground" />
        ) : (
          <WifiOff className="h-4 w-4 text-warning-soft-foreground" />
        )}
        {t("offlineMode.title")}
        <span className="text-xs font-normal text-muted-foreground" data-testid="offline-mode-connection">
          {isOnline ? t("offlineMode.online") : t("offlineMode.offline")}
          {paused ? ` · ${t("offlineMode.paused")}` : ""}
        </span>
      </h3>
      <p className="text-xs text-muted-foreground">{t("offlineMode.intro")}</p>
    </div>
  );
}

function OfflineSyncControls({
  t,
  isOnline,
  paused,
  actor,
  counts,
  busy,
  act,
}: Pick<OfflineModePanelViewProps, "t" | "isOnline" | "paused" | "counts" | "busy" | "act"> & { actor: BrowserActor }) {
  return (
    <>
      <dl className="grid grid-cols-2 gap-2 text-xs" data-testid="offline-mode-counts">
        {(["saved-locally", "pending-sync", "synced", "failed"] as BrowserOperationStatus[]).map((status) => (
          <div key={status} className={`rounded-md px-2 py-1.5 ${STATUS_STYLE[status]}`}>
            <dt>{t(STATUS_KEY[status])}</dt>
            <dd className="text-base font-semibold" data-testid={`offline-mode-count-${status}`}>
              {counts[status]}
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !isOnline || paused}
          onClick={() => void act(() => runSync())}
          data-testid="offline-mode-sync-now"
        >
          <RefreshCw className="h-4 w-4 me-1" />
          {t("offlineMode.syncNow")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void act(async () => {
              setBrowserSyncPaused(actor, !paused);
              if (paused && isOnline) await runSync();
            })
          }
          data-testid="offline-mode-pause"
        >
          {paused ? <Play className="h-4 w-4 me-1" /> : <Pause className="h-4 w-4 me-1" />}
          {paused ? t("offlineMode.resume") : t("offlineMode.pause")}
        </Button>
      </div>
    </>
  );
}

function OfflineRecordList({
  t,
  actor,
  busy,
  act,
  records,
  explain,
  kindTitle,
  reviewer,
  setNotice,
}: OfflineModePanelViewProps & { actor: BrowserActor }) {
  const [limit, setLimit] = useState(50);
  // An older conflict can block an entire stream. Keep all held entries reachable.
  const visible = records.filter((record) => record.state !== "discarded").reverse();
  const held = (row: BrowserOperationRecord) => ["conflict", "rejected", "needs_review"].includes(row.state);
  visible.sort((a, b) => Number(held(b)) - Number(held(a)));
  return (
    <ul className="space-y-2" data-testid="offline-mode-records">
      {records.filter((record) => record.state !== "discarded").length === 0 && (
        <li className="text-sm text-muted-foreground">{t("offlineMode.empty")}</li>
      )}
      {visible.slice(0, limit).map((record) => (
        <OfflineRecordItem
          key={record.id}
          record={record}
          actor={actor}
          t={t}
          busy={busy}
          act={act}
          explain={explain}
          kindTitle={kindTitle}
          reviewer={reviewer}
          setNotice={setNotice}
        />
      ))}
      {visible.length > limit && (
        <li>
          <Button variant="outline" size="sm" onClick={() => setLimit((value) => value + 50)}>
            {browserText("more")}
          </Button>
        </li>
      )}
    </ul>
  );
}

export function OfflineModePanelView(props: OfflineModePanelViewProps) {
  const { t, isOnline, paused, actor, notice, kindTitle } = props;
  return (
    <section className="space-y-4" data-testid="offline-mode-panel" aria-label={t("offlineMode.title")}>
      <OfflinePanelHeader t={t} isOnline={isOnline} paused={paused} />

      {!actor ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("offlineMode.notSignedIn")}
        </p>
      ) : (
        <>
          <OfflineSyncControls {...props} actor={actor} />

          {notice && (
            <p role="alert" className="text-xs text-destructive-soft-foreground">
              {notice}
              <ErrorHelpButton />
            </p>
          )}

          <OfflineRecordList {...props} actor={actor} />

          <OfflineStorageTools {...props} actor={actor} />
        </>
      )}

      <OfflineCoverageList t={t} kindTitle={kindTitle} />
    </section>
  );
}
