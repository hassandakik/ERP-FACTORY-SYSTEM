/**
 * The loading-session history of an invoice: every session ever opened against
 * it, with the exports for one session or for the whole invoice.
 *
 * It reads only the session rows and reports which row was acted on, so the
 * page keeps deciding what "resume" and "view" mean.
 *
 * Extracted from FactoryInvoiceLoadingScan.tsx during the god-file split.
 */
import type { DataTableColumn } from "@/components/ui/data-table";
import { List, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { StatusBadge } from "./StatusBadge";
import type { SessionSummary } from "../types";
import { fmtTime } from "../utils";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { useToast } from "@/hooks/use-toast";
import { downloadFromUrl, exportFileName } from "@/lib/exportFile";
import { downloadFactoryPdf } from "../../shared/downloadFactoryPdf";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";

const SESSION_TO_BALES_COLUMNS: DataTableColumn<SessionSummary>[] = [
  {
    id: "session",
    header: <FactoryLoadingMessage k="factory-loading.session2" />,
    className: "font-mono text-sm",
    cell: (s) => <>#{s.id}</>,
  },
  {
    id: "status",
    header: <FactoryLoadingMessage k="factory-loading.status" />,
    cell: (s) => <StatusBadge status={s.status} />,
  },
  {
    id: "truckDriver",
    header: <FactoryLoadingMessage k="factory-loading.truckDriver" />,
    className: "text-sm text-muted-foreground",
    cell: (s) => (s.truckNo || s.driverName ? [s.truckNo, s.driverName].filter(Boolean).join(" / ") : "—"),
  },
  {
    id: "started",
    header: <FactoryLoadingMessage k="factory-loading.started" />,
    className: "text-sm text-muted-foreground whitespace-nowrap",
    cell: (s) => fmtTime(s.startedAt),
  },
  {
    id: "completed",
    header: <FactoryLoadingMessage k="factory-loading.completed" />,
    className: "text-sm text-muted-foreground whitespace-nowrap",
    cell: (s) => fmtTime(s.completedAt),
  },
  {
    id: "bales",
    header: <FactoryLoadingMessage k="factory-loading.bales3" />,
    align: "end",
    className: "font-medium",
    cell: (s) => s.totalBales,
  },
];

export function SessionHistoryCard({
  invoiceId,
  sessions,
  activeSessionId,
  onViewSession,
  onResumeSession,
}: {
  invoiceId: number | null;
  sessions: SessionSummary[];
  activeSessionId: number | null;
  onViewSession: (sessionId: number) => void;
  onResumeSession: (sessionId: number) => void;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { toast } = useToast();
  const downloadExcel = async (url: string, subject: string) => {
    try {
      await downloadFromUrl(url, { fileName: exportFileName(subject, "xlsx") });
    } catch (error) {
      toast({
        title: t("factory-loading.exportFailed"),
        description: error instanceof Error ? error.message : t("factory-loading.pleaseTryAgain"),
        variant: "destructive",
      });
    }
  };
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm font-medium">{t("factory-loading.loadingSessions")}</CardTitle>
          <ReportExportMenu
            size="sm"
            disabled={invoiceId === null}
            data-testid="button-export-full-report"
            options={[
              {
                id: "excel",
                kind: "excel",
                label: t("factory-loading.exportExcelFullReport"),
                testId: "button-export-report-excel",
                onSelect: () =>
                  downloadExcel(
                    `/api/factory/invoices/${invoiceId}/loading-report/export/excel`,
                    `invoice ${invoiceId} loading report`
                  ),
              },
              {
                id: "pdf",
                kind: "pdf",
                label: t("factory-loading.exportPdfFullReport"),
                testId: "button-export-report-pdf",
                onSelect: () =>
                  downloadFactoryPdf(
                    `/api/factory/invoices/${invoiceId}/loading-report/export/pdf`,
                    `invoice ${invoiceId} loading report`,
                    toast
                  ),
              },
            ]}
          />
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="table-responsive">
          <DataTable
            columns={[
              ...SESSION_TO_BALES_COLUMNS,
              {
                id: "actions",
                header: "",
                label: t("factory-loading.actions"),
                align: "end",
                headerClassName: "w-16",
                phone: "actions",
                cell: (s) => (
                  <div className="flex items-center justify-end gap-1">
                    {s.status !== "CANCELLED" && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => onViewSession(s.id)}
                        data-testid={`button-view-session-bales-${s.id}`}
                        title={t("factory-loading.viewManageBales")}
                      >
                        <List className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {s.status === "OPEN" && s.id !== activeSessionId && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onResumeSession(s.id)}
                        data-testid={`button-resume-session-${s.id}`}
                        title={t("factory-loading.resumeThisSession")}
                      >
                        <RotateCcw className="h-3.5 w-3.5 me-1" />
                        {t("factory-loading.resume")}
                      </Button>
                    )}
                    <ReportExportMenu
                      variant="ghost"
                      size="sm"
                      data-testid={`button-session-export-${s.id}`}
                      options={[
                        {
                          id: "excel",
                          kind: "excel",
                          label: t("factory-loading.exportExcelSession"),
                          testId: `button-session-excel-${s.id}`,
                          onSelect: () =>
                            downloadExcel(
                              `/api/factory/invoice-loading-sessions/${s.id}/export/excel`,
                              `loading session ${s.id}`
                            ),
                        },
                        {
                          id: "pdf",
                          kind: "pdf",
                          label: t("factory-loading.exportPdfSession"),
                          testId: `button-session-pdf-${s.id}`,
                          onSelect: () =>
                            downloadFactoryPdf(
                              `/api/factory/invoice-loading-sessions/${s.id}/export/pdf`,
                              `loading session ${s.id}`,
                              toast
                            ),
                        },
                      ]}
                    />
                  </div>
                ),
              },
            ]}
            rows={sessions}
            rowKey={(s) => s.id}
            rowProps={(s) => ({
              "data-testid": `row-session-${s.id}`,
              className: s.id === activeSessionId ? "bg-blue-50 dark:bg-blue-950/40" : "",
            })}
          />
        </div>
      </CardContent>
    </Card>
  );
}
