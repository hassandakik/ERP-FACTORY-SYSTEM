import { formatDateTime } from "@/lib/format";
import { getErrorDetails } from "@shared/errorUtils";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  MessageCircle,
  ChevronDown,
  ChevronRight,
  Users,
  CheckCircle,
  XCircle,
  Loader2,
  Send,
  Clock,
} from "lucide-react";
import type { GreenChat } from "./ContainersWhatsAppSectionTypes";
import { useContainersWhatsAppSectionState } from "./useContainersWhatsAppSectionState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog, SettingsWhatsappMessage } from "@/i18n/catalog/settings-whatsapp";

const HOURS = Array.from({ length: 24 }, (_, i) => ({
  value: String(i),
  label: `${String(i).padStart(2, "0")}:00`,
}));

/** Hours at which the message can be sent. */
function SendHourOptions() {
  return (
    <SelectContent>
      {HOURS.map((h) => (
        <SelectItem key={h.value} value={h.value}>
          {h.label}
        </SelectItem>
      ))}
    </SelectContent>
  );
}

export function ContainersWhatsAppSection() {
  const { t, tNode } = useModuleTranslation(settingsWhatsappCatalog);
  const {
    toast,
    setExpanded,
    expanded,
    groupChatId,
    setGroupChatId,
    scheduleEnabled,
    setScheduleEnabled,
    scheduleHour,
    setScheduleHour,
    setShowGroupPicker,
    showGroupPicker,
    setChatsLoading,
    chatsLoading,
    setChats,
    chats,
    settings,
    isLoading,
    saveMutation,
    testSendMutation,
  } = useContainersWhatsAppSectionState();

  async function loadChats() {
    setChatsLoading(true);
    try {
      const res = await apiRequest("GET", "/api/whatsapp/chats");
      const data = (await res.json()) as GreenChat[];
      setChats(data.filter((c) => c.type === "group" || String(c.id).endsWith("@g.us")));
      setShowGroupPicker(true);
    } catch (e) {
      toast({
        title: t("settings-whatsapp.couldNotLoadChats"),
        description: getErrorDetails(e).message,
        variant: "destructive",
      });
    } finally {
      setChatsLoading(false);
    }
  }

  const selectedChat = chats.find((c) => c.id === groupChatId);

  const renderConnectionStatus = () =>
    settings?.hasCredentials && settings?.waEnabled ? (
      <>
        <CheckCircle className="h-4 w-4 text-success-soft-foreground" />
        <span className="text-muted-foreground">{t("settings-whatsapp.whatsappConnectedAndEnabled")}</span>
      </>
    ) : settings?.hasCredentials ? (
      <>
        <XCircle className="h-4 w-4 text-warning-soft-foreground" />
        <span className="text-muted-foreground">{t("settings-whatsapp.credentialsSetButWhatsapp2")}</span>
      </>
    ) : (
      <>
        <XCircle className="h-4 w-4 text-destructive-soft-foreground" />
        <span className="text-muted-foreground">{t("settings-whatsapp.whatsappNotConfiguredSet")}</span>
      </>
    );
  const renderLoader2 = () => (
    <div className="space-y-2">
      <Label className="text-sm font-medium flex items-center gap-1.5">
        <Users className="h-3.5 w-3.5" /> {t("settings-whatsapp.targetGroup")}
      </Label>

      {groupChatId ? (
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant="secondary" className="font-mono text-xs">
            {selectedChat?.name ?? groupChatId}
          </Badge>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs"
            onClick={() => {
              setGroupChatId("");
              setShowGroupPicker(false);
            }}
            data-testid="button-clear-containers-wa-group"
          >
            {t("settings-whatsapp.change")}
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{t("settings-whatsapp.noGroupSelected")}</p>
      )}

      {!showGroupPicker && (
        <Button
          size="sm"
          variant="outline"
          onClick={voidAsync(loadChats)}
          disabled={chatsLoading || !settings?.hasCredentials}
          data-testid="button-load-containers-wa-chats"
        >
          {chatsLoading ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
              {t("settings-whatsapp.loadingGroups")}
            </>
          ) : (
            <>
              <Users className="h-3.5 w-3.5 me-1.5" />
              {t("settings-whatsapp.fetchWhatsappGroups")}
            </>
          )}
        </Button>
      )}

      {showGroupPicker && chats.length > 0 && (
        <div className="space-y-1 max-h-48 overflow-y-auto rounded-md border p-1">
          {chats.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`w-full text-start px-3 py-2 rounded-sm text-xs hover-elevate ${groupChatId === c.id ? "bg-primary/10 text-primary font-medium" : ""}`}
              onClick={() => {
                setGroupChatId(c.id);
                setShowGroupPicker(false);
              }}
              data-testid={`option-wa-group-${c.id}`}
            >
              {c.name}
              <span className="text-muted-foreground ms-2 font-mono">{c.id}</span>
            </button>
          ))}
        </div>
      )}

      {renderChatPicker(showGroupPicker, chats)}
    </div>
  );
  return (
    <div className="rounded-md border">
      <button
        type="button"
        className="w-full flex items-center justify-between p-4 hover-elevate"
        onClick={() => setExpanded((v) => !v)}
        data-testid="button-toggle-containers-wa"
      >
        <WhatsAppHeading />
        <div className="flex items-center gap-2 shrink-0">
          {settings?.groupChatId ? (
            <Badge variant="secondary" className="text-xs">
              {t("settings-whatsapp.configured2")}
            </Badge>
          ) : (
            <Badge variant="outline" className="text-xs">
              {t("settings-whatsapp.notSet")}
            </Badge>
          )}
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-4 w-4 text-muted-foreground rtl:-scale-x-100" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="border-t p-4 space-y-5">
          {isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("settings-whatsapp.loadingSettings")}
            </div>
          ) : (
            <>
              {/* Credential check */}
              <div className="flex items-center gap-2 text-sm">{renderConnectionStatus()}</div>

              <Separator />
              {/* Group chat selection */}
              {renderLoader2()}

              <Separator />

              {/* Schedule */}
              <div className="space-y-3">
                <Label className="text-sm font-medium flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" /> {t("settings-whatsapp.dailySchedule")}
                </Label>

                <div className="flex items-center gap-3">
                  <Switch
                    aria-label={t("settings-whatsapp.dailySchedule")}
                    checked={scheduleEnabled}
                    onCheckedChange={setScheduleEnabled}
                    data-testid="switch-containers-wa-schedule"
                  />
                  <span className="text-sm">
                    {scheduleEnabled ? t("settings-whatsapp.enabled") : t("settings-whatsapp.disabled")}
                  </span>
                </div>

                {scheduleEnabled && (
                  <div className="flex items-center gap-3 flex-wrap">
                    <Label htmlFor="containers-wa-hour" className="text-xs text-muted-foreground">
                      {t("settings-whatsapp.sendAt")}
                    </Label>
                    <Select value={String(scheduleHour)} onValueChange={(v) => setScheduleHour(Number(v))}>
                      <SelectTrigger className="w-28" id="containers-wa-hour" data-testid="select-containers-wa-hour">
                        <SelectValue />
                      </SelectTrigger>
                      <SendHourOptions />
                    </Select>
                    <span className="text-xs text-muted-foreground">
                      {t("settings-whatsapp.serverLocalTimeChecked")}
                    </span>
                  </div>
                )}

                {settings?.lastSentAt && (
                  <p className="text-xs text-muted-foreground">
                    {tNode("settings-whatsapp.lastSent", { value: formatDateTime(settings.lastSentAt) })}
                  </p>
                )}
              </div>

              <Separator />

              {/* Actions */}
              <div className="flex gap-2 flex-wrap">
                <Button
                  size="sm"
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending}
                  data-testid="button-save-containers-wa"
                >
                  {saveMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" /> : null}
                  {t("settings-whatsapp.saveSettings")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => testSendMutation.mutate()}
                  disabled={
                    testSendMutation.isPending || !groupChatId || !settings?.hasCredentials || !settings?.waEnabled
                  }
                  data-testid="button-test-containers-wa"
                >
                  {testSendMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
                  ) : (
                    <Send className="h-3.5 w-3.5 me-1.5" />
                  )}
                  {t("settings-whatsapp.testSendPdf")}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function renderChatPicker(showGroupPicker: boolean, chats: GreenChat[]) {
  if (!showGroupPicker || chats.length > 0) return null;
  return (
    <p className="text-xs text-muted-foreground">
      <SettingsWhatsappMessage k="settings-whatsapp.noGroupsFoundMake" />
    </p>
  );
}

function WhatsAppHeading() {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  return (
    <div className="flex items-center gap-3">
      <MessageCircle className="h-4 w-4 text-success-soft-foreground" />
      <div className="text-start">
        <p className="text-sm font-medium">{t("settings-whatsapp.containersOtwWhatsapp")}</p>
        <p className="text-xs text-muted-foreground">{t("settings-whatsapp.sendTheContainersTable")}</p>
      </div>
    </div>
  );
}
