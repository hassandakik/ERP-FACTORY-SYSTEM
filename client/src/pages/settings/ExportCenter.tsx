import { visibleTabInterval } from "@/lib/queryPolicies";
import { getErrorDetails } from "@shared/errorUtils";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Zap, Download, MessageCircle, Building2 } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { authenticatedUserQueryOptions } from "@/contracts/sessionQueryContracts";
import { useToast } from "@/hooks/use-toast";

import {
  Recipient,
  ExportSettings,
  Company,
  BackupStatus,
  WaSettings,
  WaRecipient,
  NpSettings,
} from "./ExportCenterTypes";
import { ExportProgressDialog } from "./ExportProgressDialog";
import { DailyExportTab } from "./DailyExportTab";
import { canSendAllCompanyExportToWhatsApp } from "./ExportCenterHelpers";
import { RecipientsTab } from "./RecipientsTab";
import { StockReportSection } from "./StockReportSection";
import { PosWhatsAppSection } from "./PosWhatsAppSection";
import { ContainersWhatsAppSection } from "./ContainersWhatsAppSection";
import { TransferWhatsAppSection } from "./TransferWhatsAppSection";
import { StockTransferExportWhatsAppSection } from "./StockTransferExportWhatsAppSection";
import { AgentDutyWhatsAppSection } from "./AgentDutyWhatsAppSection";
import { SectionHeading } from "@/components/ui/section-heading";
import { voidAsync } from "@/lib/voidAsync";
import { useSendViaWhatsApp } from "./useSendViaWhatsApp";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog } from "@/i18n/catalog/settings-exports";

const EXPORT_CENTER_TABS = ["daily", "stock-containers", "wa-groups"] as const;
type ExportCenterTab = (typeof EXPORT_CENTER_TABS)[number];

function runMatchesHistoryFilter(status: string, historyFilter: string): boolean {
  if (historyFilter === "all") return true;
  if (historyFilter === "success") return status === "success";
  if (historyFilter === "failed") return status === "failed" || status === "partial_failed";
  if (historyFilter === "running") return status === "running";
  return true;
}

/** Sections of the export centre. */
function ExportCenterTabs() {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <TabsList aria-label={t("settings-exports.exportSections")}>
      <TabsTrigger value="daily">
        <Download className="h-4 w-4" /> {t("settings-exports.dailyExport")}
      </TabsTrigger>
      <TabsTrigger value="stock-containers">
        <Building2 className="h-4 w-4" /> {t("settings-exports.stockContainers")}
      </TabsTrigger>
      <TabsTrigger value="wa-groups">
        <MessageCircle className="h-4 w-4" /> {t("settings-exports.posWa")}
      </TabsTrigger>
    </TabsList>
  );
}

export function ExportCenter() {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: currentUser } = useQuery(authenticatedUserQueryOptions());
  const canSendWa = canSendAllCompanyExportToWhatsApp(currentUser?.role);

  // Shared UI state
  const [tab, setTab] = useExportTab();
  const [progressOpen, setProgressOpen] = useState(false);
  const [activeJobId, setActiveJobId] = useState("");
  const [activeMode, setActiveMode] = useState<"download" | "email">("download");

  // Daily Export local state
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [showCompanies, setShowCompanies] = useState(false);
  const [showHistory, setShowHistory] = useState(true);
  const [historyFilter, setHistoryFilter] = useState("all");

  // Gmail local state
  const [gmailUser, setGmailUser] = useState("");
  const [gmailPassword, setGmailPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [savingGmail, setSavingGmail] = useState(false);

  // Queries
  // The settings read also verifies permission for the all-company export
  // center. Do not fan out more restricted requests before it succeeds.
  const exportSettingsQuery = useQuery<ExportSettings>({
    queryKey: ["/api/export/settings"],
    enabled: tab === "daily",
    retry: false,
  });
  const exportSettings = exportSettingsQuery.data;
  const dailyReady = tab === "daily" && exportSettingsQuery.isSuccess;
  const { data: emailRecipients = [] } = useQuery<Recipient[]>({
    queryKey: ["/api/export/recipients"],
    enabled: dailyReady,
  });
  const { data: companies = [] } = useQuery<Company[]>({
    queryKey: ["/api/export/companies"],
    enabled: dailyReady,
  });
  const {
    data: backupStatus,
    isFetching: backupFetching,
    refetch: refetchBackup,
  } = useQuery<BackupStatus>({
    queryKey: ["/api/export/backup-status"],
    enabled: dailyReady,
    refetchInterval: dailyReady ? visibleTabInterval(60_000) : false,
  });
  const { data: waSettings } = useQuery<WaSettings>({ queryKey: ["/api/whatsapp/settings"], enabled: dailyReady });
  const { data: waRecipients = [] } = useQuery<WaRecipient[]>({
    queryKey: ["/api/whatsapp/recipients"],
    enabled: dailyReady,
  });
  const { data: npSettings } = useQuery<NpSettings>({ queryKey: ["/api/whatsapp/np-settings"], enabled: dailyReady });

  // Computed
  const waGroups = waRecipients.filter((r) => r.isGroup && r.active);
  const waReady = !!(waSettings?.enabled && waSettings?.dailyRecipientId);
  const dailyWaGroup = waRecipients.find((r) => r.id === waSettings?.dailyRecipientId);
  const npWaGroup = waRecipients.find((r) => r.id === npSettings?.recipientId);
  const filteredRuns = (backupStatus?.recentRuns ?? []).filter((r) => runMatchesHistoryFilter(r.status, historyFilter));

  // Handlers
  const { startExport, sendViaWaMutation, sendViaWhatsApp } = useSendViaWhatsApp({
    fromDate,
    toDate,
    setActiveJobId,
    setActiveMode,
    setProgressOpen,
    toast,
    refetchBackup,
  });

  const saveGmailSettings = async () => {
    setSavingGmail(true);
    try {
      const body: { scheduleEnabled: boolean; gmailUser?: string; gmailAppPassword?: string } = {
        scheduleEnabled: exportSettings?.scheduleEnabled ?? false,
      };
      if (gmailUser) body.gmailUser = gmailUser;
      if (gmailPassword) body.gmailAppPassword = gmailPassword;
      await apiRequest("PUT", "/api/export/settings", body);
      void qc.invalidateQueries({ queryKey: ["/api/export/settings"] });
      setGmailUser("");
      setGmailPassword("");
      toast({ title: t("settings-exports.settingsSaved") });
    } catch (e) {
      toast({
        variant: "destructive",
        title: t("settings-exports.saveFailed"),
        description: getErrorDetails(e).message,
      });
    } finally {
      setSavingGmail(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 w-full min-w-0 max-w-full pb-20">
      <div className="flex flex-col gap-1">
        <SectionHeading>
          <Zap className="h-6 w-6 text-brand-soft-foreground" /> {t("settings-exports.exportCenter")}
        </SectionHeading>
        <p className="text-muted-foreground">{t("settings-exports.manageAutomaticBackupsSchedule")}</p>
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as ExportCenterTab)} className="w-full">
        <ExportCenterTabs />

        <TabsContent value="daily">
          {exportSettingsQuery.isError ? (
            <div className="space-y-3 rounded-lg border p-5" role="alert">
              <p className="font-medium">{t("settings-exports.dailyExportUnavailable")}</p>
              <p className="text-sm text-muted-foreground">{getErrorDetails(exportSettingsQuery.error).message}</p>
              <Button variant="outline" size="sm" onClick={() => void exportSettingsQuery.refetch()}>
                {t("settings-exports.retry")}
              </Button>
            </div>
          ) : !dailyReady ? (
            <p className="py-6 text-sm text-muted-foreground">{t("settings-exports.loadingExportSettings")}</p>
          ) : (
            <>
              <DailyExportTab
                backupStatus={backupStatus}
                backupFetching={backupFetching}
                refetchBackup={voidAsync(refetchBackup)}
                companies={companies}
                fromDate={fromDate}
                setFromDate={setFromDate}
                toDate={toDate}
                setToDate={setToDate}
                startExport={voidAsync(startExport)}
                recipients={emailRecipients}
                settings={exportSettings}
                waReady={waReady}
                sendingWa={sendViaWaMutation.isPending}
                sendViaWhatsApp={sendViaWhatsApp}
                canSendWa={canSendWa}
                showCompanies={showCompanies}
                setShowCompanies={setShowCompanies}
                showHistory={showHistory}
                setShowHistory={setShowHistory}
                historyFilter={historyFilter}
                setHistoryFilter={setHistoryFilter}
                filteredRuns={filteredRuns}
              />
              <section className="mt-8 border-t pt-6" aria-labelledby="recipients-settings-heading">
                <div className="mb-1 flex items-center gap-2">
                  <h3 id="recipients-settings-heading" className="text-base font-semibold">
                    {t("settings-exports.recipientsDeliverySettings")}
                  </h3>
                </div>
                <p className="mb-4 text-sm text-muted-foreground">
                  {t("settings-exports.manageEmailRecipientsWhatsapp")}
                </p>
                <RecipientsTab
                  emailRecipients={emailRecipients}
                  waGroups={waGroups}
                  waRecipients={waRecipients}
                  dailyWaGroup={dailyWaGroup}
                  npWaGroup={npWaGroup}
                  exportSettings={exportSettings}
                  gmailUser={gmailUser}
                  setGmailUser={setGmailUser}
                  gmailPassword={gmailPassword}
                  setGmailPassword={setGmailPassword}
                  showPassword={showPassword}
                  setShowPassword={setShowPassword}
                  savingGmail={savingGmail}
                  saveGmailSettings={voidAsync(saveGmailSettings)}
                />
              </section>
            </>
          )}
        </TabsContent>

        <TabsContent value="stock-containers">
          <div className="space-y-4">
            <StockReportSection />
            <ContainersWhatsAppSection />
            <TransferWhatsAppSection />
            <StockTransferExportWhatsAppSection />
            <AgentDutyWhatsAppSection />
          </div>
        </TabsContent>

        <TabsContent value="wa-groups">
          <PosWhatsAppSection />
        </TabsContent>
      </Tabs>

      {activeJobId && (
        <ExportProgressDialog
          jobId={activeJobId}
          mode={activeMode}
          open={progressOpen}
          onClose={() => {
            setProgressOpen(false);
            setActiveJobId("");
            void refetchBackup();
          }}
        />
      )}
    </div>
  );
}

function useExportTab() {
  return useHubQueryState<ExportCenterTab>({
    key: "tab",
    allowedValues: EXPORT_CENTER_TABS,
    defaultValue: "daily",
  });
}
