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
      toast({ title: "Import complete", description: describeImport(result) });
    } catch (err: unknown) {
      toast({ title: "Import failed", description: getErrorMessage(err), variant: "destructive" });
    } finally {
      setImportLoading(false);
    }
  };
  return { reactivateMutation, handleImportFile };
}

function describeImport(result: { created?: number; updated?: number; skipped?: number; errors?: string[] }) {
  const parts: string[] = [];
  if (result.created) parts.push(`${result.created} created`);
  if (result.updated) parts.push(`${result.updated} updated`);
  if (result.skipped) parts.push(`${result.skipped} skipped`);
  // The first rows that were left out, with the reason; the count above covers the rest.
  const problems = (result.errors ?? []).slice(0, 3);
  return [parts.join(", "), ...problems].filter(Boolean).join("; ") || "No changes";
}
