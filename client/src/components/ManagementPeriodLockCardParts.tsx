import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatNumber } from "@/lib/format/numbers";
import { confirmAction } from "@/components/ConfirmHost";
import type { ManagementLockPreview, ManagementPeriodLock } from "./useManagementPeriodLock";

function describeLockState(status: ManagementPeriodLock["status"]) {
  const state = status.data?.current;
  if (status.isPending) return "Loading…";
  if (state?.lockedThrough) {
    return `Locked through ${state.lockedThrough} · Actual opening USD ${formatNumber(state.baseline?.netPosition ?? 0)}`;
  }
  return "No management lock is active.";
}

export function ManagementPeriodLockStatusLine({ status }: { status: ManagementPeriodLock["status"] }) {
  if (status.isError) {
    return <p className="text-sm text-destructive">Management lock unavailable. Refresh before changing it.</p>;
  }
  return <p className="text-sm">{describeLockState(status)}</p>;
}

export function ManagementPeriodLockFields({ lock, canReopen }: { lock: ManagementPeriodLock; canReopen: boolean }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-sm">
        Lock through date
        <Input type="date" value={lock.date} onChange={(e) => lock.changeDate(e.target.value)} />
      </label>
      {canReopen && lock.status.data?.current?.lockedThrough && (
        <label className="text-sm">
          Reason for reopening
          <Textarea
            value={lock.reason}
            onChange={(e) => lock.setReason(e.target.value)}
            placeholder="Explain why the posting lock needs to be reopened"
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
  const { date, preview, reason, status, mutation } = lock;
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        disabled={!date || mutation.isPending || !status.data?.supported}
        onClick={() => mutation.mutate("preview")}
      >
        Preview opening
      </Button>
      <Button
        disabled={!preview || preview.lockedThrough !== date || mutation.isPending}
        onClick={() => void confirmLock(lock)}
      >
        Lock period
      </Button>
      {canReopen && status.data?.current?.lockedThrough && (
        <Button
          variant="outline"
          disabled={!reason.trim() || mutation.isPending}
          onClick={() => void confirmReopen(lock)}
        >
          Reopen lock
        </Button>
      )}
    </div>
  );
}

export function ManagementPeriodLockPreviewSummary({ preview }: { preview: ManagementLockPreview }) {
  return (
    <div className="text-sm space-y-1">
      <p>Reviewed opening as of {preview.lockedThrough}</p>
      <p>
        Assets USD {formatNumber(preview.snapshot.forUs.total)} · Liabilities USD{" "}
        {formatNumber(preview.snapshot.onUs.total)}
      </p>
      <p className="font-semibold">
        Actual Net Position USD {formatNumber(preview.snapshot.netPosition)}; movement baseline USD 0.00
      </p>
    </div>
  );
}
