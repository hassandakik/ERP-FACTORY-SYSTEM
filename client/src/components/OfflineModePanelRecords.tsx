import { formatDateTime } from "@/lib/format";
import { OFFLINE_MODE_ENABLED, OFFLINE_POS_CASH_ENABLED } from "@/lib/featureFlags";
// Extracted from ./OfflineModePanelView.tsx
import { Download, Trash2 } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { StatusBadge, type StatusKind } from "@/components/StatusBadge";
import { type ApplicationTranslationKey } from "@/i18n/applicationTranslations";
import type { BrowserOperationRecord } from "@/lib/db";
import {
  browserOperationStatus,
  clearFinishedBrowserOperations,
  type BrowserActor,
  type BrowserOperationStatus,
} from "@/lib/offline/browserOutbox";
import { approveBrowserOperation, discardBrowserOperation, retryBrowserOperation } from "@/lib/offline/browserSync";
import { OFFLINE_UNAVAILABLE_CATEGORIES, SUPPORTED_OFFLINE_WRITES } from "@/lib/offline/offlineCoverage";
import { browserText } from "@/lib/offline/browserTransactionMessages";
import { isVerifiedOfflineReadVaultUnlocked } from "@/lib/offline/offlineReadCache";
import { OfflineTransactionDetails } from "./OfflineTransactionDetails";
import { statusPillClass } from "@/lib/statusColors";
import { confirmAction } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { offlineError } from "@/lib/offline/offlineError";

export const STATUS_KEY: Record<BrowserOperationStatus, ApplicationTranslationKey> = {
  "saved-locally": "offlineMode.savedLocally",
  "pending-sync": "offlineMode.pendingSync",
  synced: "offlineMode.synced",
  failed: "offlineMode.failed",
  discarded: "offlineMode.discarded",
};

// Tints for the summary count tiles (not status pills; the record pill uses StatusBadge).
export const STATUS_STYLE: Record<BrowserOperationStatus, string> = {
  "saved-locally": statusPillClass("info"),
  "pending-sync": statusPillClass("warning"),
  synced: statusPillClass("success"),
  failed: statusPillClass("danger"),
  discarded: statusPillClass("neutral"),
};

const STATUS_KIND: Record<BrowserOperationStatus, StatusKind> = {
  "saved-locally": "info",
  "pending-sync": "pending",
  synced: "success",
  failed: "failed",
  discarded: "cancelled",
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export type Translate = (key: ApplicationTranslationKey) => string;
export type Act = (work: () => Promise<unknown>) => Promise<void>;

type OfflineRecordActionsProps = {
  record: BrowserOperationRecord;
  status: BrowserOperationStatus;
  actor: BrowserActor;
  t: Translate;
  busy: boolean;
  act: Act;
  reviewer: boolean;
  setNotice: Dispatch<SetStateAction<string | null>>;
};

/** Retry, approve (reviewers, overridable conflicts) and discard for one record. */
function OfflineRecordActions({ record, status, actor, t, busy, act, reviewer, setNotice }: OfflineRecordActionsProps) {
  if (status === "synced" || status === "discarded" || record.state === "sending") return null;
  const { retry, discard, confirm } = recordActions(record, status);
  const run = (task: () => Promise<unknown>) =>
    void act(async () => {
      if (!isVerifiedOfflineReadVaultUnlocked(actor)) throw offlineError("OFFLINE_ACTOR_NOT_PREPARED");
      await task();
    });
  return (
    <div className="flex flex-wrap gap-2 pt-1">
      {retry && (
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => run(() => retryBrowserOperation(actor, record.id, record))}
        >
          {t("offlineMode.retry")}
        </Button>
      )}
      {record.state === "conflict" && record.conflictOverridable && reviewer && (
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={voidAsync(async () => {
            if (await confirm("approve")) run(() => approveBrowserOperation(actor, record.id, record));
          })}
          data-testid="offline-mode-approve"
        >
          {t("offlineMode.approve")}
        </Button>
      )}
      {discard && (
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          data-testid="offline-mode-discard"
          onClick={voidAsync(async () => {
            if (await confirm("discard"))
              run(async () => {
                const result = await discardBrowserOperation(actor, record.id, undefined, record);
                if (result === "needs-connection") setNotice(t("offlineMode.discardNeedsConnection"));
                if (result === "already-applied") setNotice(browserText("posted"));
                if (result === "needs-review") setNotice(browserText("review"));
                if (result === "busy") setNotice(browserText("changed"));
              });
          })}
        >
          {t("offlineMode.discard")}
        </Button>
      )}
    </div>
  );
}

export function OfflineRecordItem({
  record,
  actor,
  t,
  busy,
  act,
  explain,
  kindTitle,
  reviewer,
  setNotice,
}: {
  record: BrowserOperationRecord;
  actor: BrowserActor;
  t: Translate;
  busy: boolean;
  act: Act;
  explain: (record: BrowserOperationRecord) => string | null;
  kindTitle: (kind: string) => string;
  reviewer: boolean;
  setNotice: Dispatch<SetStateAction<string | null>>;
}) {
  const status = browserOperationStatus(record.state);
  const reason = explain(record);
  return (
    <li key={record.id} className="border rounded-md p-2 space-y-1" data-testid="offline-mode-record">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">
          {kindTitle(record.kind)}
          <span className="text-muted-foreground font-normal"> · #{record.localRef}</span>
        </span>
        <StatusBadge
          status={STATUS_KIND[status]}
          label={t(STATUS_KEY[status])}
          showIcon={false}
          className="whitespace-nowrap"
          data-testid="offline-mode-record-status"
        />
      </div>
      <p className="text-[11px] text-muted-foreground font-mono">
        {formatDateTime(record.capturedAt)} · {record.id.slice(0, 8)}
        {record.cloudRef ? ` · ${t("offlineMode.cloudRef")} #${record.cloudRef}` : ""}
      </p>
      {reason && <p className="text-xs">{reason}</p>}
      <OfflineTransactionDetails actor={actor} record={record} busy={busy} act={act} />
      <OfflineRecordActions
        record={record}
        status={status}
        actor={actor}
        t={t}
        busy={busy}
        act={act}
        reviewer={reviewer}
        setNotice={setNotice}
      />
    </li>
  );
}

export function OfflineStorageTools({
  t,
  actor,
  counts,
  busy,
  act,
  storage,
  download,
}: {
  t: Translate;
  actor: BrowserActor;
  counts: Record<BrowserOperationStatus, number>;
  busy: boolean;
  act: Act;
  storage: { usage: number; quota: number } | null;
  download: () => Promise<void>;
}) {
  return (
    <div className="border-t pt-3 space-y-2">
      <h4 className="text-xs font-semibold">{t("offlineMode.storageTitle")}</h4>
      {storage && (
        <p className="text-xs text-muted-foreground" data-testid="offline-mode-storage">
          {t("offlineMode.storageUsed")}: {formatBytes(storage.usage)} / {formatBytes(storage.quota)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy || counts.synced === 0}
          onClick={() => void act(() => clearFinishedBrowserOperations(actor))}
          data-testid="offline-mode-clear-synced"
        >
          <Trash2 className="h-4 w-4 me-1" />
          {t("offlineMode.clearSynced")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || counts["saved-locally"] + counts["pending-sync"] + counts.failed === 0}
          onClick={() => void download()}
          data-testid="offline-mode-recovery"
        >
          <Download className="h-4 w-4 me-1" />
          {t("offlineMode.recovery")}
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground">{t("offlineMode.recoveryHelp")}</p>
    </div>
  );
}

export function OfflineCoverageList({ t, kindTitle }: { t: Translate; kindTitle: (kind: string) => string }) {
  return (
    <div className="border-t pt-3 space-y-1">
      <h4 className="text-xs font-semibold">{t("offlineMode.availableTitle")}</h4>
      <ul className="text-xs text-muted-foreground list-disc ms-4" data-testid="offline-mode-supported">
        {SUPPORTED_OFFLINE_WRITES.filter(
          (write) => !OFFLINE_POS_CASH_ENABLED || OFFLINE_MODE_ENABLED || write.kind === "pos.sale.v1"
        ).map((write) => (
          <li key={write.kind}>
            {OFFLINE_POS_CASH_ENABLED && !OFFLINE_MODE_ENABLED
              ? t("offlineMode.kind.posCashPilot")
              : kindTitle(write.kind)}
          </li>
        ))}
      </ul>
      <h4 className="text-xs font-semibold pt-2">{t("offlineMode.unavailableTitle")}</h4>
      <ul className="text-xs text-muted-foreground list-disc ms-4" data-testid="offline-mode-unavailable">
        {OFFLINE_UNAVAILABLE_CATEGORIES.map((category) => (
          <li key={category}>{t(`offlineMode.unavailable.${category}` as ApplicationTranslationKey)}</li>
        ))}
      </ul>
    </div>
  );
}

function recordActions(record: BrowserOperationRecord, status: BrowserOperationStatus) {
  const review = record.state === "needs_review";
  const code = record.lastError;
  const retry = review
    ? code === "OFFLINE_RECEIPT_UNVERIFIED" || code === "OFFLINE_DELIVERY_UNCERTAIN"
    : record.state !== "saved";
  const discard = review
    ? code === "OFFLINE_DISCARD_PENDING" ||
      (record.attempts === 0 && (code === "OFFLINE_UNSENT_LEGACY" || code === "OFFLINE_UNSENT_UNREADABLE"))
    : status === "failed" || record.state === "saved";
  const confirm = (action: "approve" | "discard") =>
    confirmAction({
      title: browserText(action),
      tone: action === "discard" ? "destructive" : "warning",
      details: [{ label: "ID", value: record.id.slice(0, 8) }],
    });
  return { retry, discard, confirm };
}
