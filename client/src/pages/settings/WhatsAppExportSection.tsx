import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  MessageSquare,
  CheckCircle,
  XCircle,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  Loader2,
  AlertTriangle,
  Moon,
} from "lucide-react";
import { SettingSwitchRow } from "./SettingSwitchRow";
import { useWhatsAppExportSectionState } from "./useWhatsAppExportSectionState";
import { WhatsAppExportSectionContent } from "./WhatsAppExportSectionContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog } from "@/i18n/catalog/settings-exports";

/** How to open an account with the sending service. */
function GreenApiAccountHint() {
  const { tNode } = useModuleTranslation(settingsExportsCatalog);
  return (
    <p className="text-xs text-muted-foreground">
      {tNode("settings-exports.createAFreeAccount", {
        a: (
          <a href="https://green-api.com" target="_blank" rel="noreferrer" className="underline">
            green-api.com
          </a>
        ),
      })}
    </p>
  );
}

export function WhatsAppExportSection() {
  const { t, tNode } = useModuleTranslation(settingsExportsCatalog);
  const {
    setExpanded,
    expanded,
    instanceId,
    setInstanceId,
    apiToken,
    setApiToken,
    showGroupPicker,
    newChatId,
    setNewChatId,
    newName,
    setNewName,
    setCheckStateEnabled,
    settings,
    refetchInstanceState,
    instanceStateLoading,
    instanceStateData,
    recipients,
    loadingRecipients,
    recipientsError,
    refetchRecipients,
    loadingChats,
    saveSettings,
    toggleEnabled,
    addRecipient,
    addFromChat,
    toggleActive,
    deleteRecipient,
    handleFetchChats,
    groups,
  } = useWhatsAppExportSectionState();

  const renderAlertTriangle = () => (
    <div className="flex items-center gap-2 flex-wrap">
      <Button
        size="default"
        onClick={() => saveSettings.mutate()}
        disabled={saveSettings.isPending}
        data-testid="button-wa-save-credentials"
      >
        {saveSettings.isPending ? t("settings-exports.saving") : t("settings-exports.saveCredentials")}
      </Button>
      {settings?.hasCredentials && (
        <Button
          size="default"
          variant="outline"
          onClick={() => {
            setCheckStateEnabled(true);
            void refetchInstanceState();
          }}
          disabled={instanceStateLoading}
          data-testid="button-check-main-instance-state"
        >
          {instanceStateLoading ? (
            <Loader2 className="h-4 w-4 animate-spin me-2" />
          ) : (
            <RefreshCw className="h-4 w-4 me-2" />
          )}
          {t("settings-exports.checkStatus")}
        </Button>
      )}
      {instanceStateData &&
        (instanceStateData.state === "authorized" ? (
          <Badge variant="success" className="gap-1">
            <CheckCircle className="h-3 w-3" />
            {t("settings-exports.authorized")}
          </Badge>
        ) : instanceStateData.state === "sleepMode" ? (
          <Badge variant="warning" className="gap-1">
            <Moon className="h-3 w-3" />
            {t("settings-exports.sleeping")}
          </Badge>
        ) : instanceStateData.state === "notAuthorized" ? (
          <Badge
            variant="destructive"
            className="bg-destructive-soft text-destructive-soft-foreground border-transparent gap-1"
          >
            <XCircle className="h-3 w-3" />
            {t("settings-exports.notAuthorized")}
          </Badge>
        ) : instanceStateData.state === "yellowCard" ? (
          <Badge variant="warning" className="gap-1">
            <AlertTriangle className="h-3 w-3" />
            {t("settings-exports.warning")}
          </Badge>
        ) : (
          <Badge variant="secondary" className="gap-1">
            <XCircle className="h-3 w-3 text-muted-foreground" />
            {t("settings-exports.unknown")}
          </Badge>
        ))}
    </div>
  );
  return (
    <div className="border rounded-md">
      <button
        className="w-full flex items-center justify-between p-4 text-start"
        onClick={() => setExpanded((v) => !v)}
        data-testid="button-whatsapp-section-toggle"
      >
        <div className="flex items-center gap-3">
          <MessageSquare className="h-5 w-5 text-success-soft-foreground" />
          <div>
            <p className="font-semibold">{t("settings-exports.whatsappExport")}</p>
            <p className="text-sm text-muted-foreground">{t("settings-exports.greenApiCredentialsRecipients")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {settings?.enabled && <Badge variant="success">{t("settings-exports.active")}</Badge>}
          {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />}
        </div>
      </button>
      {expanded && (
        <div className="border-t p-4 space-y-6">
          {/* ── Credentials ─────────────────────────────────────────── */}
          <div className="space-y-3">
            <p className="text-sm font-medium">{t("settings-exports.greenApiCredentials")}</p>
            <GreenApiAccountHint />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="wa-instance">{t("settings-exports.instanceId")}</Label>
                <Input
                  id="wa-instance"
                  data-testid="input-wa-instance-id"
                  placeholder="e.g. 1101234567"
                  value={instanceId || settings?.instanceId || ""}
                  onChange={(e) => setInstanceId(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="wa-token">{t("settings-exports.apiToken")}</Label>
                <Input
                  id="wa-token"
                  data-testid="input-wa-api-token"
                  type="password"
                  placeholder={t("settings-exports.pasteYourApiToken")}
                  value={apiToken}
                  onChange={(e) => setApiToken(e.target.value)}
                />
              </div>
            </div>
            {renderAlertTriangle()}
            {instanceStateData?.state === "sleepMode" && (
              <p className="text-xs text-warning-soft-foreground mt-2 bg-warning-soft rounded-sm px-2 py-1.5">
                {tNode("settings-exports.yourGreenApiInstance", {
                  a: (
                    <a
                      href="https://console.green-api.com"
                      target="_blank"
                      rel="noreferrer"
                      className="underline font-medium"
                    >
                      console.green-api.com
                    </a>
                  ),
                })}
              </p>
            )}
            {instanceStateData?.state === "notAuthorized" && (
              <p className="text-xs text-destructive-soft-foreground mt-2 bg-destructive-soft rounded-sm px-2 py-1.5">
                {tNode("settings-exports.yourWhatsappSessionHas", {
                  a: (
                    <a
                      href="https://console.green-api.com"
                      target="_blank"
                      rel="noreferrer"
                      className="underline font-medium"
                    >
                      console.green-api.com
                    </a>
                  ),
                })}
              </p>
            )}
          </div>

          <Separator />

          {/* ── Enable toggle ────────────────────────────────────────── */}
          <SettingSwitchRow
            id="wa-enabled"
            label={t("settings-exports.enableWhatsappSending")}
            data-testid="switch-wa-enabled"
            checked={settings?.enabled ?? false}
            onCheckedChange={(v) => toggleEnabled.mutate(v)}
            disabled={!settings?.hasCredentials}
          >
            {t("settings-exports.masterSwitchEnablesAll")}
          </SettingSwitchRow>

          <Separator />

          {/* ── Recipients ──────────────────────────────────────────── */}
          <WhatsAppExportSectionContent
            addFromChat={addFromChat}
            addRecipient={addRecipient}
            deleteRecipient={deleteRecipient}
            groups={groups}
            handleFetchChats={handleFetchChats}
            loadingChats={loadingChats}
            loadingRecipients={loadingRecipients}
            newChatId={newChatId}
            newName={newName}
            recipients={recipients}
            recipientsError={recipientsError}
            refetchRecipients={refetchRecipients}
            setNewChatId={setNewChatId}
            setNewName={setNewName}
            settings={settings}
            showGroupPicker={showGroupPicker}
            toggleActive={toggleActive}
          />
        </div>
      )}
    </div>
  );
}
