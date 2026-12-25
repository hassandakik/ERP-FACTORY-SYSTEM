import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatNumber } from "@/lib/format/numbers";
import { confirmAction } from "@/components/ConfirmHost";
import type { ManagementLockPreview, ManagementPeriodLock } from "./useManagementPeriodLock";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { fiscalPeriodCatalog } from "@/i18n/catalog/fiscal-period";

function describeLockState(status: ManagementPeriodLock["status"]) {
  const state = status.data?.current;
  if (status.isPending) return "Loading…";
  if (state?.lockedThrough) {
    return `Locked through ${state.lockedThrough} · Actual opening USD ${formatNumber(state.baseline?.netPosition ?? 0)}`;
  }
  return "No management lock is active.";
}

export function ManagementPeriodLockStatusLine({ status }: { status: ManagementPeriodLock["status"] }) {
  const { t } = useModuleTranslation(fiscalPeriodCatalog);
  if (status.isError) {
    return <p className="text-sm text-destructive">{t("fiscal-period.managementLock")}</p>;
  }
  return <p className="text-sm">{describeLockState(status)}</p>;
}

export function ManagementPeriodLockFields({ lock, canReopen }: { lock: ManagementPeriodLock; canReopen: boolean }) {
  const { t } = useModuleTranslation(fiscalPeriodCatalog);
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-sm">
        {t("fiscal-period.lockThroughDate")}
        <Input type="date" value={lock.date} onChange={(e) => lock.changeDate(e.target.value)} />
      </label>
      {canReopen && lock.status.data?.current?.lockedThrough && (
        <label className="text-sm">
          {t("fiscal-period.reasonReopening")}
          <Textarea
            value={lock.reason}
            onChange={(e) => lock.setReason(e.target.value)}
            placeholder={t("fiscal-period.explainWhyPosting")}
          />
        </label>
      )}
    </div>
  );
}

async function confirmLock(lock: ManagementPeriodLock) {
  if (
    await confirmAction({
      title: "Lock period",
      details: [{ label: "Lock through", value: lock.date }],
      description: "Lock this date and all earlier financial postings? No voucher will be created.",
    })
  )
    lock.mutation.mutate("lock");
}

async function confirmReopen(lock: ManagementPeriodLock) {
  if (
    await confirmAction({
      title: "Reopen lock",
      details: [{ label: "Locked through", value: lock.status.data?.current?.lockedThrough ?? "" }],
      description: "Reopen the management lock? Prior corrections remain immutable.",
    })
  )
    lock.mutation.mutate("reopen");
}

export function ManagementPeriodLockActions({ lock, canReopen }: { lock: ManagementPeriodLock; canReopen: boolean }) {
  const { t } = useModuleTranslation(fiscalPeriodCatalog);
  const { date, preview, reason, status, mutation } = lock;
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        disabled={!date || mutation.isPending || !status.data?.supported}
        onClick={() => mutation.mutate("preview")}
      >
        {t("fiscal-period.previewOpening")}
      </Button>
      <Button
        disabled={!preview || preview.lockedThrough !== date || mutation.isPending}
        onClick={() => void confirmLock(lock)}
      >
        {t("fiscal-period.lockPeriod")}
      </Button>
      {canReopen && status.data?.current?.lockedThrough && (
        <Button
          variant="outline"
          disabled={!reason.trim() || mutation.isPending}
          onClick={() => void confirmReopen(lock)}
        >
          {t("fiscal-period.reopenLock")}
        </Button>
      )}
    </div>
  );
}

export function ManagementPeriodLockPreviewSummary({ preview }: { preview: ManagementLockPreview }) {
  const { tNode } = useModuleTranslation(fiscalPeriodCatalog);
  return (
    <div className="text-sm space-y-1">
      <p>{tNode("fiscal-period.reviewedOpening", { lockedThrough: preview.lockedThrough })}</p>
      <p>
        {tNode("fiscal-period.assetsUsdLiabilities", {
          total: formatNumber(preview.snapshot.forUs.total),
          total2: formatNumber(preview.snapshot.onUs.total),
        })}
      </p>
      <p className="font-semibold">
        {tNode("fiscal-period.actualNetPositionUsd", { netPosition: formatNumber(preview.snapshot.netPosition) })}
      </p>
    </div>
  );
}
