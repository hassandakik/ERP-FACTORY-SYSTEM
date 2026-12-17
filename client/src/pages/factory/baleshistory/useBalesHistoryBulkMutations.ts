// Extracted from ./useBalesHistoryRowActions.ts
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type { useBalesHistoryDataModel } from "./useBalesHistoryDataModel";
import { API } from "@/lib/api/endpoints";

export function useBalesHistoryBulkMutations({
  modeApiRequest,
  recordChanges,
  setAuthError,
  setImportingNames,
  setReimporting,
  setRemoveDialogOpen,
  setSelectedIds,
  toast,
}: Pick<
  Awaited<ReturnType<typeof useBalesHistoryDataModel>>,
  | "modeApiRequest"
  | "recordChanges"
  | "setAuthError"
  | "setImportingNames"
  | "setReimporting"
  | "setRemoveDialogOpen"
  | "setSelectedIds"
  | "toast"
>) {
  const removeMutation = useMutation({
    mutationFn: async ({
      ids,
      supervisorUsername,
      supervisorPassword,
      reason,
    }: {
      ids: number[];
      supervisorUsername: string;
      supervisorPassword: string;
      reason: string;
    }) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const response = await modeApiRequest("POST", "/api/factory/stock-entry/remove", {
        baleIds: ids,
        supervisorUsername,
        supervisorPassword,
        reason,
      });
      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || "Failed to remove bales");
      }
      return response.json();
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/stock-entry/in-stock"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      toast({ title: "Bales Removed", description: `${result.removed} bale(s) removed from stock` });
      setSelectedIds(new Set());
      setRemoveDialogOpen(false);
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      setAuthError(error.message);
    },
  });

  const bulkUpdateNamesMutation = useMutation({
    mutationFn: async (file: File) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/factory/bales/bulk-update-names", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Upload failed");
      }
      return res.json();
    },
    onSuccess: (data) => {
      toast({
        title: "Names updated",
        description: `Updated ${data.updated} bale${data.updated !== 1 ? "s" : ""}, skipped ${data.skipped}.`,
      });
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
    },
    onError: (err: Error) => {
      if (err?._handledGlobally) return;
      toast({ title: "Import failed", description: err.message, variant: "destructive" });
    },
    onSettled: () => setImportingNames(false),
  });

  const reimportMutation = useMutation({
    mutationFn: async (file: File) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/factory/bales/reimport", {
        method: "POST",
        body: formData,
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Reimport failed");
      }
      return res.json();
    },
    onSuccess: (data) => {
      toast({
        title: "Bales reimported",
        description: `Successfully reimported ${data.imported} bale(s) (${parseFloat(data.totalWeight).toFixed(1)} kg).`,
      });
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/stock-entry/in-stock"] });
    },
    onError: (err: Error) => {
      if (err?._handledGlobally) return;
      toast({ title: "Reimport failed", description: err.message, variant: "destructive" });
    },
    onSettled: () => setReimporting(false),
  });
  return { removeMutation, bulkUpdateNamesMutation, reimportMutation };
}
