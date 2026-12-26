import { getErrorDetails } from "@shared/errorUtils";
import { Download, Mail, MessageSquare, AlertTriangle, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { BackupRun } from "./ExportCenterTypes";
import { fmtBytes, fmtTime, runTypeLabel, runTypeBadgeClass } from "./ExportCenterHelpers";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog, SettingsExportsMessage } from "@/i18n/catalog/settings-exports";

/** What the run saved and where it was sent. */
function BackupRunDetails({
  run,
  isRunning,
  retryEmail,
  retryWhatsApp,
}: {
  run: BackupRun;
  isRunning: boolean;
  retryEmail: () => Promise<void>;
  retryWhatsApp: () => Promise<void>;
}) {
  const { tNode, t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-muted-foreground">
      <div className="flex items-center gap-1">
        <ChevronRight className="h-3 w-3 rtl:-scale-x-100" />{" "}
        {tNode("settings-exports.companiesFiles", {
          companiesCount: run.companiesCount || 0,
          companyFilesCount: run.companyFilesCount || 0,
        })}
      </div>

      {/* Email status */}
      {run.emailAttempted && (
        <div className="flex items-center gap-1.5">
          <Mail className={`h-3 w-3 ${run.emailSuccess ? "text-success-soft-foreground" : "text-destructive"}`} />
          <span>
            {tNode("settings-exports.email", {
              value: run.emailSuccess ? t("settings-exports.sent") : t("settings-exports.failed"),
            })}
          </span>
          {!run.emailSuccess && !isRunning && (
            <button onClick={voidAsync(retryEmail)} className="text-primary hover:underline font-medium ms-1">
              {t("settings-exports.retry")}
            </button>
          )}
        </div>
      )}

      {/* WhatsApp status */}
      {run.whatsappAttempted && (
        <div className="flex items-center gap-1.5">
          <MessageSquare
            className={`h-3 w-3 ${run.whatsappSuccess ? "text-success-soft-foreground" : "text-destructive"}`}
          />
          <span>
            {tNode("settings-exports.whatsapp", {
              value: run.whatsappSuccess ? t("settings-exports.sent") : t("settings-exports.failed"),
            })}
          </span>
          {!run.whatsappSuccess && !isRunning && (
            <button onClick={voidAsync(retryWhatsApp)} className="text-primary hover:underline font-medium ms-1">
              {t("settings-exports.retry")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function RunRow({ run }: { run: BackupRun }) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const { toast } = useToast();
  const qc = useQueryClient();

  const retryEmail = async () => {
    try {
      await apiRequest("POST", `/api/export/retry-email/${run.id}`);
      toast({ title: t("settings-exports.retryRequested"), description: t("settings-exports.systemWillAttemptTo") });
      void qc.invalidateQueries({ queryKey: ["/api/export/backup-status"] });
    } catch (e) {
      toast({
        variant: "destructive",
        title: t("settings-exports.retryFailed"),
        description: getErrorDetails(e).message,
      });
    }
  };

  const retryWhatsApp = async () => {
    try {
      await apiRequest("POST", `/api/export/retry-whatsapp/${run.id}`);
      toast({ title: t("settings-exports.retryRequested"), description: t("settings-exports.systemWillAttemptTo2") });
      void qc.invalidateQueries({ queryKey: ["/api/export/backup-status"] });
    } catch (e) {
      toast({
        variant: "destructive",
        title: t("settings-exports.retryFailed"),
        description: getErrorDetails(e).message,
      });
    }
  };

  const isFailed = run.status === "failed" || run.status === "partial_failed";
  const isRunning = run.status === "running";
  const renderDownload = () => (
    <div className="flex items-center gap-2">
      {run.zipSizeBytes && (
        <span className="text-muted-foreground flex items-center gap-1">
          <Download className="h-3 w-3" />
          {fmtBytes(run.zipSizeBytes)}
        </span>
      )}
      {run.status === "success" && <Badge variant="success">{t("settings-exports.success")}</Badge>}
      {run.status === "partial_failed" && <Badge variant="warning">{t("settings-exports.partialFail")}</Badge>}
      {run.status === "failed" && (
        <Badge variant="destructive" className="border-0">
          {t("settings-exports.failed")}
        </Badge>
      )}
      {isRunning && (
        <Badge variant="secondary" className="animate-pulse">
          {t("settings-exports.running")}
        </Badge>
      )}
    </div>
  );
  return (
    <div className="flex flex-col gap-2 p-3 rounded-md border bg-card/50 text-xs" data-testid={`run-row-${run.id}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Badge className={`px-1.5 py-0 text-[11px] uppercase font-bold border-0 ${runTypeBadgeClass(run.runType)}`}>
            {runTypeLabel(run.runType)}
          </Badge>
          <span className="font-medium text-muted-foreground">{fmtTime(run.startedAt)}</span>
        </div>
        {renderDownload()}
      </div>

      <BackupRunDetails run={run} isRunning={isRunning} retryEmail={retryEmail} retryWhatsApp={retryWhatsApp} />

      {renderFailureDetails(isFailed, run)}
    </div>
  );
}

function renderFailureDetails(isFailed: boolean, run: BackupRun) {
  return (
    isFailed &&
    (run.emailError || run.whatsappError || run.skippedReason) && (
      <div className="mt-1 p-2 rounded-sm bg-destructive/10 text-destructive border border-destructive/20 flex items-start gap-2">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          {run.emailError && (
            <p>
              <SettingsExportsMessage k="settings-exports.email2" params={{ emailError: run.emailError }} />
            </p>
          )}
          {run.whatsappError && (
            <p>
              <SettingsExportsMessage k="settings-exports.whatsapp2" params={{ whatsappError: run.whatsappError }} />
            </p>
          )}
          {run.skippedReason && (
            <p>
              <SettingsExportsMessage k="settings-exports.note" params={{ skippedReason: run.skippedReason }} />
            </p>
          )}
        </div>
      </div>
    )
  );
}
