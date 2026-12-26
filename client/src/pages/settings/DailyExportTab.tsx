import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Download, Mail, MessageSquare, Building2 } from "lucide-react";
import { Recipient, ExportSettings, Company, BackupStatus, BackupRun } from "./ExportCenterTypes";
import { Badge } from "@/components/ui/badge";
import { BackupHistoryCard } from "./BackupHistoryCard";
import { BackupStatusCard } from "./BackupStatusCard";
import { ExportDateRangeFields } from "./ExportDateRangeFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog, settingsExportsText } from "@/i18n/catalog/settings-exports";

interface DailyExportTabProps {
  backupStatus?: BackupStatus;
  backupFetching: boolean;
  refetchBackup: () => void;
  companies: Company[];
  fromDate: string;
  setFromDate: (d: string) => void;
  toDate: string;
  setToDate: (d: string) => void;
  startExport: (mode: "download" | "email") => void;
  recipients: Recipient[];
  settings?: ExportSettings;
  waReady: boolean;
  sendingWa: boolean;
  sendViaWhatsApp: () => void;
  /** Admin / Owner / Developer only; the server returns 403 to everyone else. */
  canSendWa: boolean;
  showCompanies: boolean;
  setShowCompanies: (v: boolean | ((v: boolean) => boolean)) => void;
  showHistory: boolean;
  setShowHistory: (v: boolean | ((v: boolean) => boolean)) => void;
  historyFilter: string;
  setHistoryFilter: (f: string) => void;
  filteredRuns: BackupRun[];
}

export function DailyExportTab({
  backupStatus,
  backupFetching,
  refetchBackup,
  companies,
  fromDate,
  setFromDate,
  toDate,
  setToDate,
  startExport,
  recipients,
  settings,
  waReady,
  sendingWa,
  sendViaWhatsApp,
  canSendWa,
  showCompanies,
  setShowCompanies,
  showHistory,
  setShowHistory,
  historyFilter,
  setHistoryFilter,
  filteredRuns,
}: DailyExportTabProps) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <div className="space-y-5 mt-4">
      {backupStatus && (
        <BackupStatusCard status={backupStatus} onRefresh={refetchBackup} isRefreshing={backupFetching} />
      )}

      <Card className="overflow-hidden">
        <CreateExportHeader />
        <CardContent className="space-y-5 p-4 sm:p-5">
          <ExportCompaniesSummary
            companies={companies}
            showCompanies={showCompanies}
            setShowCompanies={setShowCompanies}
          />

          <ExportDateRangeFields fromDate={fromDate} setFromDate={setFromDate} toDate={toDate} setToDate={setToDate} />

          <div>
            <p className="mb-2 text-sm font-medium">{t("settings-exports.chooseHowToDeliver")}</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <Button
                className="h-11 justify-start"
                disabled={companies.length === 0}
                onClick={() => startExport("download")}
                data-testid="button-export-now"
              >
                <Download className="me-2 h-4 w-4" />
                {t("settings-exports.downloadZip")}
              </Button>
              <Button
                variant="outline"
                className="h-11 justify-start"
                onClick={() => startExport("email")}
                disabled={recipients.length === 0 || !settings?.gmailUser}
                data-testid="menu-export-email"
              >
                <Mail className="me-2 h-4 w-4" />
                {t("settings-exports.sendByEmail")}
              </Button>
              {canSendWa && (
                <Button
                  variant="outline"
                  className="h-11 justify-start"
                  onClick={sendViaWhatsApp}
                  disabled={!waReady || sendingWa}
                  data-testid="menu-export-whatsapp"
                >
                  <MessageSquare className="me-2 h-4 w-4 text-success-soft-foreground" />
                  {sendingWa ? t("settings-exports.sending") : t("settings-exports.sendToWhatsapp")}
                </Button>
              )}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{formatDateRange(fromDate, toDate)}</p>
          </div>
        </CardContent>
      </Card>
      <BackupHistoryCard
        recentRunCount={(backupStatus?.recentRuns ?? []).length}
        filteredRuns={filteredRuns}
        showHistory={showHistory}
        setShowHistory={setShowHistory}
        historyFilter={historyFilter}
        setHistoryFilter={setHistoryFilter}
      />
    </div>
  );
}

function formatDateRange(fromDate: string, toDate: string) {
  return fromDate || toDate
    ? settingsExportsText("settings-exports.selectedRangeTo", {
        fromDate: String(fromDate || "—"),
        toDate: String(toDate || "—"),
      })
    : settingsExportsText("settings-exports.fullHistorySelected");
}

function CreateExportHeader() {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <CardHeader className="border-b bg-muted/20 pb-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Download className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <CardTitle className="text-base">{t("settings-exports.createAnExport")}</CardTitle>
          <CardDescription className="mt-1">{t("settings-exports.downloadTheFullCompany")}</CardDescription>
        </div>
      </div>
    </CardHeader>
  );
}

function ExportCompaniesSummary({
  companies,
  showCompanies,
  setShowCompanies,
}: Pick<DailyExportTabProps, "companies" | "showCompanies" | "setShowCompanies">) {
  const { t, tNode } = useModuleTranslation(settingsExportsCatalog);
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <Building2 className="h-4 w-4 text-muted-foreground" />
        <span className="font-medium">{tNode("settings-exports.companiesIncluded", { count: companies.length })}</span>
        <button
          type="button"
          className="text-xs font-medium text-primary hover:underline"
          onClick={() => setShowCompanies((v) => !v)}
          data-testid="button-toggle-companies"
        >
          {showCompanies ? t("settings-exports.hideDetails") : t("settings-exports.viewDetails")}
        </button>
      </div>

      {showCompanies && (
        <div className="flex flex-wrap gap-2 rounded-lg border bg-muted/20 p-3">
          {companies.length > 0 ? (
            companies.map((c) => (
              <Badge key={c.id} variant="outline" className="bg-background">
                {c.name}
              </Badge>
            ))
          ) : (
            <span className="text-sm text-muted-foreground">{t("settings-exports.noCompaniesAvailableFor")}</span>
          )}
        </div>
      )}
    </>
  );
}
