// Extracted from ./useFactoryWorkersRosterModel.ts
import { useSaveAction } from "@/hooks/use-save-action";
import { queryClient } from "@/lib/queryClient";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { FactoryWorker } from "@shared/schema";
import { getErrorMessage } from "./factoryWorkerErrors";
import type { useFactoryWorkersRosterState } from "./useFactoryWorkersRosterState";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";

export function useFactoryWorkersImportAndReactivate({
  recordChanges,
  toast,
  setImportLoading,
}: Pick<ReturnType<typeof useFactoryWorkersRosterState>, "recordChanges" | "toast" | "setImportLoading">) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const reactivateMutation = useSaveAction({
    mutationFn: async (id: number) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await factoryApiRequest("POST", `/api/factory/workers/${id}/reactivate`, {});
      return res.json();
    },
    success: (data: FactoryWorker) => ({
      title: t("factory-staff.workerReactivated"),
      description: t("factory-staff.isNowActiveAgain", { fullName: String(data.fullName) }),
    }),
    errorTitle: t("factory-staff.updateFailed"),
    errorFallback: t("factory-staff.anUnexpectedErrorOccurred"),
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
      if (!res.ok) throw new Error(result.message || t("factory-staff.importFailed"));
      void queryClient.invalidateQueries({ queryKey: [API.factory.workers.path] });
      toast({ title: t("factory-staff.importComplete"), description: describeImport(result) });
    } catch (err: unknown) {
      toast({ title: t("factory-staff.importFailed"), description: getErrorMessage(err), variant: "destructive" });
    } finally {
      setImportLoading(false);
    }
  };
  return { reactivateMutation, handleImportFile };
}

function describeImport(result: { created?: number; updated?: number; skipped?: number; errors?: string[] }) {
  const parts: string[] = [];
  if (result.created) parts.push(factoryStaffText("factory-staff.created", { created: result.created }));
  if (result.updated) parts.push(factoryStaffText("factory-staff.updated", { updated: result.updated }));
  if (result.skipped) parts.push(factoryStaffText("factory-staff.skipped", { skipped: result.skipped }));
  // The first rows that were left out, with the reason; the count above covers the rest.
  const problems = (result.errors ?? []).slice(0, 3);
  return [parts.join(", "), ...problems].filter(Boolean).join("; ") || factoryStaffText("factory-staff.noChanges");
}
