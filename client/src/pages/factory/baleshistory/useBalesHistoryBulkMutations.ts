import type { ExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
// Extracted from ./useBalesHistoryRowActions.ts
import type { useBalesHistoryDataModel } from "./useBalesHistoryDataModel";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";
import { isHandledGlobally } from "@/lib/saveErrorToast";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";

export function useBalesHistoryBulkMutations({
  modeApiRequest,
  recordChanges,
  setAuthError,
  setImportingNames,
  setReimporting,
  setRemoveDialogOpen,
  setSelectedIds,
}: Pick<
  Awaited<ReturnType<typeof useBalesHistoryDataModel>>,
  | "modeApiRequest"
  | "recordChanges"
  | "setAuthError"
  | "setImportingNames"
  | "setReimporting"
  | "setRemoveDialogOpen"
  | "setSelectedIds"
>) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const removeMutation = useSaveAction({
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
    invalidate: [[API.factory.bales.path], ["/api/factory/stock-entry/in-stock"], [API.factory.mixBatches.path]],
    success: (result) => ({
      title: t("factory-stock.balesRemoved"),
      description: t("factory-stock.baleSRemovedFrom", { removed: String(result.removed) }),
    }),
    onSaved: () => {
      setSelectedIds(new Set());
      setRemoveDialogOpen(false);
    },
    // The dialog itself shows why it was refused.
    errorTitle: shownOnScreen,
    onFailed: (error) => {
      if (!isHandledGlobally(error)) setAuthError(error.message ?? "");
    },
  });

  const bulkUpdateNamesMutation = useSaveAction({
    mutationFn: createBulkUpdateNamesRequest({ recordChanges, t }),
    invalidate: [[API.factory.bales.path]],
    success: (data) => ({
      title: t("factory-stock.namesUpdated"),
      description: t("factory-stock.updatedBalesSkipped", {
        count: Number(data.updated),
        updated: String(data.updated),
        skipped: String(data.skipped),
      }),
    }),
    onSaved: () => setImportingNames(false),
    errorTitle: t("factory-stock.importFailed"),
    onFailed: () => setImportingNames(false),
  });

  const reimportMutation = useSaveAction({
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
    invalidate: [[API.factory.bales.path], ["/api/factory/stock-entry/in-stock"]],
    success: (data) => ({
      title: t("factory-stock.balesReimported"),
      description: t("factory-stock.successfullyReimportedBaleS", {
        imported: String(data.imported),
        totalWeight: String(parseFloat(data.totalWeight).toFixed(1)),
      }),
    }),
    onSaved: () => setReimporting(false),
    errorTitle: t("factory-stock.reimportFailed"),
    onFailed: () => setReimporting(false),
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
