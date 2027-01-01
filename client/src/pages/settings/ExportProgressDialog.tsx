import type { JobStep } from "./ExportCenterTypes";
import { getErrorDetails } from "@shared/errorUtils";
import { useState, useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle2, XCircle } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { JobStatus } from "./ExportCenterTypes";
import { StepIcon } from "./ExportCenterComponents";
import { voidAsync } from "@/lib/voidAsync";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog, SettingsExportsMessage } from "@/i18n/catalog/settings-exports";

/** Shows how far a step is. */
function ExportStepIcon({ step }: { step: JobStep }) {
  return (
    <span
      className={
        step.type === "success"
          ? "text-success-soft-foreground"
          : step.type === "error"
            ? "text-destructive"
            : step.type === "warning"
              ? "text-warning-soft-foreground"
              : "text-foreground"
      }
    >
      {step.message}
    </span>
  );
}

export function ExportProgressDialog({
  jobId,
  mode,
  open,
  onClose,
}: {
  jobId: string;
  mode: "download" | "email";
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!open || !jobId) return;
    setJob(null);
    setDownloaded(false);
    const poll = async () => {
      try {
        const data = (await (await apiRequest("GET", `/api/export/job/${jobId}`)).json()) as JobStatus;
        setJob(data);
        if (data.status !== "running" && intervalRef.current) clearInterval(intervalRef.current);
      } catch (error) {
        // A dropped connection is retried by the next poll. A job the server no longer knows
        // (it restarted) will never finish: report it, or this dialog could never be closed.
        if ((error as { status?: unknown } | null)?.status !== 404) return;
        if (intervalRef.current) clearInterval(intervalRef.current);
        setJob({ status: "error", steps: [], hasZip: false, error: getErrorDetails(error).message });
      }
    };
    void poll();
    intervalRef.current = setInterval(voidAsync(poll), 600);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [open, jobId]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [job?.steps.length]);

  useEffect(() => {
    if (mode === "download" && job?.status === "done" && job.hasZip && !downloaded) {
      setDownloaded(true);
      const dateLabel = getAppDate();
      const a = document.createElement("a");
      a.href = `/api/export/download/${jobId}`;
      a.download = `DailyExport_${dateLabel}.zip`;
      a.click();
    }
  }, [job?.status, job?.hasZip, downloaded, jobId, mode]);

  const isDone = job?.status === "done";
  const isError = job?.status === "error";
  const isRunning = !job || job.status === "running";
  const renderCheckCircle2 = () => (
    <DialogTitle className="flex items-center gap-2">
      {isRunning && <Loader2 className="h-4 w-4 animate-spin text-brand-soft-foreground" />}
      {isDone && <CheckCircle2 className="h-4 w-4 text-success-soft-foreground" />}
      {isError && <XCircle className="h-4 w-4 text-destructive" />}
      {isRunning
        ? t("settings-exports.exporting")
        : isDone
          ? t("settings-exports.exportSucceeded")
          : t("settings-exports.exportFailed")}
    </DialogTitle>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v && !isRunning) onClose();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>{renderCheckCircle2()}</DialogHeader>
        <div
          ref={scrollRef}
          className="bg-muted/50 rounded-md border p-3 h-72 overflow-y-auto font-mono text-xs space-y-1.5"
          data-testid="export-progress-log"
        >
          {(!job || job.steps.length === 0) && (
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>{t("settings-exports.initialisingExportJob")}</span>
            </div>
          )}
          {job?.steps.map((step, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <StepIcon type={step.type} />
              <span className="text-muted-foreground shrink-0">{step.time}</span>
              <ExportStepIcon step={step} />
            </div>
          ))}
          {renderJobSteps(isRunning, job)}
        </div>
        {isDone && mode === "download" && <ExportSavedAlert />}
        {isDone && mode === "email" && (
          <Alert className="border-success-soft-border bg-success-soft">
            <CheckCircle2 className="h-4 w-4 text-success-soft-foreground" />
            <AlertDescription className="text-success-soft-foreground">
              {t("settings-exports.exportEmailedSuccessfullyTo")}
            </AlertDescription>
          </Alert>
        )}
        {isError && (
          <Alert variant="destructive">
            <XCircle className="h-4 w-4" />
            <AlertDescription>{job?.error || t("settings-exports.anUnexpectedErrorOccurred")}</AlertDescription>
          </Alert>
        )}
        <div className="flex justify-end">
          <Button
            variant={isDone || isError ? "default" : "outline"}
            onClick={onClose}
            disabled={isRunning}
            data-testid="button-close-progress"
          >
            {isRunning ? t("settings-exports.pleaseWait") : t("settings-exports.close")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function renderJobSteps(isRunning: boolean, job: JobStatus | null) {
  return (
    isRunning &&
    job &&
    job.steps.length > 0 && (
      <div className="flex items-center gap-1.5 text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin shrink-0" />
        <span>
          <SettingsExportsMessage k="settings-exports.working" />
        </span>
      </div>
    )
  );
}

function ExportSavedAlert() {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <Alert className="border-success-soft-border bg-success-soft">
      <CheckCircle2 className="h-4 w-4 text-success-soft-foreground" />
      <AlertDescription className="text-success-soft-foreground">
        {t("settings-exports.exportCompleteYourZip")}
      </AlertDescription>
    </Alert>
  );
}
