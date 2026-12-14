// Extracted from ./useFactoryWorkersRosterModel.ts
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { FactoryWorker } from "@shared/schema";
import { isHandledGlobally, getErrorMessage } from "./factoryWorkerErrors";
import type { useFactoryWorkersRosterState } from "./useFactoryWorkersRosterState";
import { API } from "@/lib/api/endpoints";

export function useFactoryWorkersImportAndReactivate({
  recordChanges,
  toast,
  setImportLoading,
}: Pick<ReturnType<typeof useFactoryWorkersRosterState>, "recordChanges" | "toast" | "setImportLoading">) {
  const reactivateMutation = useMutation({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("POST", `/api/factory/workers/${id}/reactivate`, {});
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed");
      }
      return res.json();
    },
    onSuccess: (data: FactoryWorker) => {
      toast({ title: "Worker reactivated", description: `${data.fullName} is now active again.` });
    },
    onError: (err: Error) => {
      if (isHandledGlobally(err)) return;
      toast({ title: "Update failed", description: getErrorMessage(err), variant: "destructive" });
    },
  });

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !recordChanges.allowed) return;
    e.target.value = "";
    setImportLoading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/factory/workers/import-excel", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.message || "Import failed");
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      const parts: string[] = [];
      if (result.created) parts.push(`${result.created} created`);
      if (result.updated) parts.push(`${result.updated} updated`);
      if (result.skipped) parts.push(`${result.skipped} skipped`);
      toast({ title: "Import complete", description: parts.join(", ") || "No changes" });
    } catch (err: unknown) {
      toast({ title: "Import failed", description: getErrorMessage(err), variant: "destructive" });
    } finally {
      setImportLoading(false);
    }
  };
  return { reactivateMutation, handleImportFile };
}
