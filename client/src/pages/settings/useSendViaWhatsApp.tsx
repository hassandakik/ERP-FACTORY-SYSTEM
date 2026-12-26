import { useSaveAction } from "@/hooks/use-save-action";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
// Extracted from ./ExportCenter.tsx
import { getErrorDetails } from "@shared/errorUtils";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { BackupStatus } from "./ExportCenterTypes";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog } from "@/i18n/catalog/settings-exports";

/** Only the date bounds the operator filled in. */
function exportDateRange(fromDate: string, toDate: string) {
  const body: { fromDate?: string; toDate?: string } = {};
  if (fromDate) body.fromDate = fromDate;
  if (toDate) body.toDate = toDate;
  return body;
}

/** A WhatsApp export runs in the background; poll its backup status a few times while it finishes. */
function scheduleBackupStatusRefreshes(refetchBackup: () => Promise<unknown>) {
  [5, 20, 45, 75, 120].forEach((s) =>
    setTimeout(
      voidAsync(() => refetchBackup()),
      s * 1000
    )
  );
}

export function useSendViaWhatsApp({
  fromDate,
  toDate,
  setActiveJobId,
  setActiveMode,
  setProgressOpen,
  toast,
  refetchBackup,
}: {
  fromDate: string;
  toDate: string;
  setActiveJobId: React.Dispatch<React.SetStateAction<string>>;
  setActiveMode: React.Dispatch<React.SetStateAction<"email" | "download">>;
  setProgressOpen: React.Dispatch<React.SetStateAction<boolean>>;
  toast: ReturnType<typeof useToast>["toast"];
  refetchBackup: (
    options?: import("@tanstack/query-core").RefetchOptions
  ) => Promise<import("@tanstack/query-core").QueryObserverResult<BackupStatus, Error>>;
}) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const startExport = async (mode: "download" | "email") => {
    try {
      const body: { mode: "download" | "email"; fromDate?: string; toDate?: string } = {
        mode,
        ...exportDateRange(fromDate, toDate),
      };
      const result = await (await apiRequest("POST", erpEndpoints.startExport, body)).json();
      setActiveJobId(result.jobId);
      setActiveMode(mode);
      setProgressOpen(true);
    } catch (e) {
      toast({
        variant: "destructive",
        title: t("settings-exports.couldNotStartExport"),
        description: getErrorDetails(e).message,
      });
    }
  };

  const sendViaWaMutation = useSaveAction({
    mutationFn: async () => {
      const body = exportDateRange(fromDate, toDate);
      return (await apiRequest("POST", erpEndpoints.sendExportWhatsApp, body)).json();
    },
    success: (data) => ({ title: t("settings-exports.whatsappExportStarted"), description: data.message }),
    onSaved: () => {
      scheduleBackupStatusRefreshes(() => refetchBackup());
    },
    errorTitle: t("settings-exports.whatsappSendFailed"),
  });

  const sendViaWhatsApp = () => sendViaWaMutation.mutate();
  return { startExport, sendViaWaMutation, sendViaWhatsApp };
}
