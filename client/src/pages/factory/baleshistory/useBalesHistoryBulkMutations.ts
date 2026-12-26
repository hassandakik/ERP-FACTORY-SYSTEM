import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
// Extracted from ./useBalesHistoryRowActions.ts
import { useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import type { useBalesHistoryDataModel } from "./useBalesHistoryDataModel";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";
import { saveErrorToast } from "@/lib/saveErrorToast";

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
  const { t } = useModuleTranslation(factoryStockCatalog);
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
      return response.json();
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/stock-entry/in-stock"] });
      void queryClient.invalidateQueries({ queryKey: [API.factory.mixBatches.path] });
      toast({
        title: t("factory-stock.balesRemoved"),
        description: t("factory-stock.baleSRemovedFrom", { removed: String(result.removed) }),
      });
      setSelectedIds(new Set());
      setRemoveDialogOpen(false);
    },
    onError: (error: Error) => {
      if (error?._handledGlobally) return;
      setAuthError(error.message);
    },
  });

  const bulkUpdateNamesMutation = useMutation({
    mutationFn: createBulkUpdateNamesRequest({ recordChanges, t }),
    onSuccess: (data) => {
      toast({
        title: t("factory-stock.namesUpdated"),
        description: t("factory-stock.updatedBalesSkipped", {
          count: Number(data.updated),
          updated: String(data.updated),
          skipped: String(data.skipped),
        }),
      });
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
    },
    onError: saveErrorToast(toast, { title: t("factory-stock.importFailed") }),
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
        throw new Error(err.message || t("factory-stock.reimportFailed"));
      }
      return res.json();
    },
    onSuccess: (data) => {
      toast({
        title: t("factory-stock.balesReimported"),
        description: t("factory-stock.successfullyReimportedBaleS", {
          imported: String(data.imported),
          totalWeight: String(parseFloat(data.totalWeight).toFixed(1)),
        }),
      });
      void queryClient.invalidateQueries({ queryKey: [API.factory.bales.path] });
      void queryClient.invalidateQueries({ queryKey: ["/api/factory/stock-entry/in-stock"] });
    },
    onError: saveErrorToast(toast, { title: t("factory-stock.reimportFailed") }),
    onSettled: () => setReimporting(false),
  });
  return { removeMutation, bulkUpdateNamesMutation, reimportMutation };
}

function createBulkUpdateNamesRequest({
  recordChanges,
  t,
}: {
  recordChanges: ExistingRecordChangeAccess;
  t: typeof factoryStockText;
}) {
  return async (file: File) => {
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
      throw new Error(err.message || t("factory-stock.uploadFailed"));
    }
    return res.json();
  };
}
