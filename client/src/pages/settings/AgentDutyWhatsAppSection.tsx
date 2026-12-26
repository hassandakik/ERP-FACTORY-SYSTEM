import { useSaveAction } from "@/hooks/use-save-action";
import { getErrorDetails } from "@shared/errorUtils";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { LoadingState } from "@/components/ui/page-state";
import { useToast } from "@/hooks/use-toast";
import {
  MessageCircle,
  ChevronDown,
  ChevronRight,
  Users,
  CheckCircle,
  XCircle,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog } from "@/i18n/catalog/settings-whatsapp";

interface AgentDutyWaSettings {
  groups: Record<string, string>;
  hasCredentials: boolean;
  waEnabled: boolean;
}

interface GreenChat {
  id: string;
  name: string;
  type: string;
}

/** Whether WhatsApp is ready to send these messages. */
function AgentDutyConnectionStatus({ settings }: { settings: AgentDutyWaSettings | undefined }) {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  return (
    <div className="flex items-center gap-2 text-sm">
      {settings?.hasCredentials && settings?.waEnabled ? (
        <>
          <CheckCircle className="h-4 w-4 text-success-soft-foreground" />
          <span className="text-muted-foreground">{t("settings-whatsapp.whatsappConnectedAndEnabled")}</span>
        </>
      ) : settings?.hasCredentials ? (
        <>
          <XCircle className="h-4 w-4 text-warning-soft-foreground" />
          <span className="text-muted-foreground">{t("settings-whatsapp.credentialsSetButWhatsapp")}</span>
        </>
      ) : (
        <>
          <XCircle className="h-4 w-4 text-destructive-soft-foreground" />
          <span className="text-muted-foreground">{t("settings-whatsapp.whatsappNotConfiguredSet")}</span>
        </>
      )}
    </div>
  );
}

export function AgentDutyWhatsAppSection() {
  const { t, tNode } = useModuleTranslation(settingsWhatsappCatalog);
  const { toast } = useToast();
  const [expanded, setExpanded] = useState(false);
  const [groups, setGroups] = useState<Record<string, string>>({});
  const [newAgentName, setNewAgentName] = useState("");
  const [chats, setChats] = useState<GreenChat[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [pickerFor, setPickerFor] = useState<string | null>(null);

  const { data: settings, isLoading } = useQuery<AgentDutyWaSettings>({
    queryKey: ["/api/git/agent-duty-wa-settings"],
    enabled: expanded,
  });

  useEffect(() => {
    if (settings) setGroups(settings.groups ?? {});
  }, [settings]);

  const saveMutation = useSaveAction({
    mutationFn: () => apiRequest("PATCH", "/api/git/agent-duty-wa-settings", { groups }),
    invalidate: [["/api/git/agent-duty-wa-settings"]],
    success: t("settings-whatsapp.agentDutyWhatsappSettings"),
    errorTitle: t("settings-whatsapp.saveFailed"),
  });

  async function loadChats() {
    setChatsLoading(true);
    try {
      const res = await apiRequest("GET", "/api/whatsapp/chats");
      const data = (await res.json()) as GreenChat[];
      setChats(data.filter((c) => c.type === "group" || String(c.id).endsWith("@g.us")));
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

  function addAgent() {
    const name = newAgentName.trim();
    if (!name) return;
    if (groups[name] !== undefined) {
      toast({ title: t("settings-whatsapp.agentAlreadyExists"), variant: "destructive" });
      return;
    }
    setGroups((prev) => ({ ...prev, [name]: "" }));
    setNewAgentName("");
  }

  function removeAgent(name: string) {
    setGroups((prev) => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
    if (pickerFor === name) setPickerFor(null);
  }

  function assignGroup(agentName: string, chatId: string) {
    setGroups((prev) => ({ ...prev, [agentName]: chatId }));
    setPickerFor(null);
  }

  const configuredCount = Object.values(groups).filter(Boolean).length;

  return (
    <div className="rounded-md border">
      <button
        type="button"
        className="w-full flex items-center justify-between p-4 hover-elevate"
        onClick={() => setExpanded((v) => !v)}
        data-testid="button-toggle-agent-duty-wa"
      >
        <div className="flex items-center gap-3">
          <MessageCircle className="h-4 w-4 text-success-soft-foreground" />
          <div className="text-start">
            <p className="text-sm font-medium">{t("settings-whatsapp.agentDutyWhatsapp")}</p>
            <p className="text-xs text-muted-foreground">{t("settings-whatsapp.mapEachClearingAgent")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {configuredCount > 0 ? (
            <Badge variant="secondary" className="text-xs">
              {tNode("settings-whatsapp.configured", { configuredCount })}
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
            <LoadingState title={t("settings-whatsapp.loadingSettings")} />
          ) : (
            <>
              <AgentDutyConnectionStatus settings={settings} />

              <Separator />

              <div className="space-y-3">
                <Label className="text-sm font-medium flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" /> {t("settings-whatsapp.agentGroupMappings")}
                </Label>
                <p className="text-xs text-muted-foreground">{t("settings-whatsapp.addEachAgentName")}</p>

                {Object.keys(groups).length === 0 && (
                  <p className="text-xs text-muted-foreground italic">{t("settings-whatsapp.noAgentsConfiguredYet")}</p>
                )}

                {Object.entries(groups).map(([name, chatId]) => {
                  const matchedChat = chats.find((c) => c.id === chatId);
                  return (
                    <div key={name} className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium w-24 shrink-0">{name}</span>
                        {chatId ? (
                          <Badge variant="secondary" className="font-mono text-xs">
                            {matchedChat?.name ?? chatId}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground italic">
                            {t("settings-whatsapp.noGroupSet")}
                          </span>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (chats.length === 0) void loadChats();
                            setPickerFor((prev) => (prev === name ? null : name));
                          }}
                          disabled={chatsLoading}
                          data-testid={`button-pick-group-${name}`}
                        >
                          {chatsLoading && pickerFor === name ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
                          ) : (
                            <Users className="h-3.5 w-3.5 me-1.5" />
                          )}
                          {chatId ? t("settings-whatsapp.change") : t("settings-whatsapp.pickGroup")}
                        </Button>
                        <Button
                          aria-label={t("settings-whatsapp.remove")}
                          size="icon"
                          variant="ghost"
                          onClick={() => removeAgent(name)}
                          data-testid={`button-remove-agent-${name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                        </Button>
                      </div>

                      {pickerFor === name && chats.length > 0 && (
                        <div className="ms-26 space-y-1 max-h-40 overflow-y-auto rounded-md border p-1 ms-28">
                          {chats.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              className={`w-full text-start px-3 py-2 rounded-sm text-xs hover-elevate ${chatId === c.id ? "bg-primary/10 text-primary font-medium" : ""}`}
                              onClick={() => assignGroup(name, c.id)}
                              data-testid={`option-wa-group-${name}-${c.id}`}
                            >
                              {c.name}
                              <span className="text-muted-foreground ms-2 font-mono">{c.id}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                <Separator />

                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    className="border rounded-md px-2 py-1 text-sm h-9 w-36 bg-background"
                    placeholder={t("settings-whatsapp.agentName")}
                    value={newAgentName}
                    onChange={(e) => setNewAgentName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addAgent()}
                    data-testid="input-new-agent-name"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={addAgent}
                    disabled={!newAgentName.trim()}
                    data-testid="button-add-agent"
                  >
                    <Plus className="h-3.5 w-3.5 me-1.5" />
                    {t("settings-whatsapp.addAgent")}
                  </Button>
                </div>
              </div>

              <Separator />

              <div className="flex gap-2 flex-wrap">
                <Button
                  size="sm"
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending}
                  data-testid="button-save-agent-duty-wa"
                >
                  {saveMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />}
                  {t("settings-whatsapp.saveSettings")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={voidAsync(loadChats)}
                  disabled={chatsLoading || !settings?.hasCredentials}
                  data-testid="button-refresh-agent-duty-wa-chats"
                >
                  {chatsLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
                  ) : (
                    <Users className="h-3.5 w-3.5 me-1.5" />
                  )}
                  {t("settings-whatsapp.refreshGroups")}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
