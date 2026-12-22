import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";

export type ManagementLockState = {
  revision: number;
  lockedThrough: string | null;
  baseline: { netPosition: number } | null;
  reason: string;
};
export type ManagementLockPreview = {
  current: ManagementLockState | null;
  lockedThrough: string;
  snapshot: { netPosition: number; forUs: { total: number }; onUs: { total: number } };
  snapshotHash: string;
};
export type ManagementLockAction = "preview" | "lock" | "reopen";
export type ManagementLockStatus = { supported: boolean; current: ManagementLockState | null };

/** State, status query and preview/lock/reopen mutation behind the management period lock card. */
export function useManagementPeriodLock(companyId: number) {
  const { toast } = useToast();
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<ManagementLockPreview | null>(null);
  const key = [API.fiscalPeriod.closures.path, "management", companyId];
  const status = useQuery<ManagementLockStatus>({
    queryKey: key,
    queryFn: async () => {
      const r = await apiRequest("GET", API.fiscalPeriod.managementClosures.path);
      return r.json();
    },
  });
  const mutation = useMutation({
    mutationFn: async (action: ManagementLockAction) => {
      const r = await apiRequest("POST", API.fiscalPeriod.close.path, {
        managementAction: action,
        periodEndDate: date || undefined,
        notes:
          action === "lock"
            ? `Lock management postings through ${date}`
            : action === "reopen"
              ? reason.trim()
              : undefined,
        expectedRevision: action === "lock" ? (preview?.current?.revision ?? 0) : (status.data?.current?.revision ?? 0),
        expectedSnapshotHash: action === "lock" ? preview?.snapshotHash : undefined,
      });
      return { action, result: await r.json() };
    },
    onSuccess: ({ action, result }) => {
      if (action === "preview") {
        setPreview(result as ManagementLockPreview);
        return;
      }
      setPreview(null);
      setDate("");
      setReason("");
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: [API.stats.netProfit.path] });
      toast({
        title: action === "lock" ? "Management posting lock saved" : "Management lock reopened",
        description: "No fiscal closing journal was posted.",
      });
    },
    onError: (error: Error) =>
      toast({ title: "Management lock failed", description: error.message, variant: "destructive" }),
  });
  const changeDate = (value: string) => {
    setDate(value);
    setPreview(null);
  };
  return { date, changeDate, reason, setReason, preview, status, mutation };
}

export type ManagementPeriodLock = ReturnType<typeof useManagementPeriodLock>;
