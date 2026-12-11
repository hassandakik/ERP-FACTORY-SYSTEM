import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { formatNumber } from "@/lib/format/numbers";
import { confirmAction } from "@/components/ConfirmHost";

type State = {
  revision: number;
  lockedThrough: string | null;
  baseline: { netPosition: number } | null;
  reason: string;
};
type Preview = {
  current: State | null;
  lockedThrough: string;
  snapshot: { netPosition: number; forUs: { total: number }; onUs: { total: number } };
  snapshotHash: string;
};
export function ManagementPeriodLockCard({ companyId, canReopen }: { companyId: number; canReopen: boolean }) {
  const { toast } = useToast();
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const key = ["/api/fiscal-period/closures", "management", companyId];
  const status = useQuery<{ supported: boolean; current: State | null }>({
    queryKey: key,
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/fiscal-period/closures?management=1");
      return r.json();
    },
  });
  const mutation = useMutation({
    mutationFn: async (action: "preview" | "lock" | "reopen") => {
      const r = await apiRequest("POST", "/api/fiscal-period/close", {
        managementAction: action,
        periodEndDate: date || undefined,
        notes: reason,
        expectedRevision: action === "lock" ? (preview?.current?.revision ?? 0) : (status.data?.current?.revision ?? 0),
        expectedSnapshotHash: action === "lock" ? preview?.snapshotHash : undefined,
      });
      return { action, result: await r.json() };
    },
    onSuccess: ({ action, result }) => {
      if (action === "preview") {
        setPreview(result as Preview);
        return;
      }
      setPreview(null);
      setDate("");
      setReason("");
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: ["/api/stats/net-profit"] });
      toast({
        title: action === "lock" ? "Management posting lock saved" : "Management lock reopened",
        description: "No fiscal closing journal was posted.",
      });
    },
    onError: (error: Error) =>
      toast({ title: "Management lock failed", description: error.message, variant: "destructive" }),
  });
  if (status.data?.supported === false) return null;
  const state = status.data?.current;
  return (
    <Card className="p-6 space-y-3">
      <h3 className="text-lg font-semibold">Management accounting lock (no fiscal journal)</h3>
      <p className="text-sm text-muted-foreground">
        Lock an approved dated Net Position baseline. Actual balances are preserved; the selected opening is zero only
        in movement reports. Corrections post in the open period.
      </p>
      {status.isError ? (
        <p className="text-sm text-destructive">Management lock unavailable. Refresh before changing it.</p>
      ) : (
        <p className="text-sm">
          {status.isPending
            ? "Loading…"
            : state?.lockedThrough
              ? `Locked through ${state.lockedThrough} · Actual opening USD ${formatNumber(state.baseline?.netPosition ?? 0)}`
              : "No management lock is active."}
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          Lock through date
          <Input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setPreview(null);
            }}
          />
        </label>
        <label className="text-sm">
          Reason
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for locking or reopening"
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={!date || mutation.isPending || !status.data?.supported}
          onClick={() => mutation.mutate("preview")}
        >
          Preview opening
        </Button>
        <Button
          disabled={!preview || !reason.trim() || mutation.isPending}
          onClick={async () => {
            if (
              await confirmAction({
                title: "Lock period",
                description: "Lock this date and all earlier financial postings? No voucher will be created.",
              })
            )
              mutation.mutate("lock");
          }}
        >
          Lock period
        </Button>
        {canReopen && state?.lockedThrough && (
          <Button
            variant="outline"
            disabled={!reason.trim() || mutation.isPending}
            onClick={async () => {
              if (
                await confirmAction({
                  title: "Reopen lock",
                  description: "Reopen the management lock? Prior corrections remain immutable.",
                })
              )
                mutation.mutate("reopen");
            }}
          >
            Reopen lock
          </Button>
        )}
      </div>
      {preview && (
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
      )}
    </Card>
  );
}
