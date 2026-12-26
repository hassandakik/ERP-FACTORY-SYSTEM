// Extracted from ./PosWhatsAppSection.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { CardContent } from "@/components/ui/card";
import { Eye, EyeOff, Loader2, Save } from "lucide-react";
import type { InstanceState, Location, PosInstanceSettings, WaChat } from "./PosWhatsAppSectionInstanceStateBadge";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog } from "@/i18n/catalog/settings-whatsapp";

async function saveLocationShiftGroup({
  id,
  name,
  whatsappGroupChatId,
}: {
  id: number;
  name: string;
  whatsappGroupChatId: string | null;
}) {
  const res = await apiRequest("PATCH", `/api/locations/${id}`, { name, whatsappGroupChatId });
  return res.json();
}

export function usePosWhatsAppSectionState() {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);

  // ── Credentials state ──
  const [instanceId, setInstanceId] = useState("");
  const [apiToken, setApiToken] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [showToken, setShowToken] = useState(false);
  const [credsDirty, setCredsDirty] = useState(false);
  const [checkStateEnabled, setCheckStateEnabled] = useState(false);

  // ── Group picker dialog state ──
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<Location | null>(null);
  const [selectedChatId, setSelectedChatId] = useState<string>("");
  const [chatSearch, setChatSearch] = useState("");

  // ── Queries ──
  const { data: posSettings, isLoading: settingsLoading } = useQuery<PosInstanceSettings>({
    queryKey: ["/api/whatsapp/settings/pos"],
  });

  const {
    data: instanceStateData,
    isLoading: instanceStateLoading,
    refetch: refetchInstanceState,
  } = useQuery<{ state: InstanceState }>({
    queryKey: ["/api/whatsapp/instance-state/pos"],
    enabled: checkStateEnabled,
    staleTime: 10_000,
    retry: false,
  });

  useEffect(() => {
    if (posSettings && !credsDirty) {
      setInstanceId(posSettings.instanceId ?? "");
      setApiToken(posSettings.apiToken ?? "");
      setEnabled(posSettings.enabled ?? true);
    }
  }, [posSettings, credsDirty]);
  const {
    data: locations = [],
    isLoading: locLoading,
    isError: locError,
    refetch: refetchLocations,
  } = useQuery<Location[]>({
    queryKey: [API.locations.list.path],
  });

  const {
    data: waChats = [],
    isLoading: chatsLoading,
    isError: chatsError,
    error: chatsErrorDetail,
    refetch: refetchChats,
  } = useQuery<WaChat[]>({
    queryKey: ["/api/whatsapp/chats/pos"],
    enabled: dialogOpen,
    staleTime: 60_000,
    retry: false,
  });

  // ── Mutations ──
  const saveCredsMutation = useSaveAction({
    mutationFn: () => apiRequest("PUT", "/api/whatsapp/settings/pos", { instanceId, apiToken, enabled }),
    invalidate: [["/api/whatsapp/settings/pos"]],
    success: t("settings-whatsapp.posWhatsappApiSaved"),
    onSaved: () => {
      setCredsDirty(false);
      setShowToken(false);
    },
    errorTitle: t("settings-whatsapp.saveFailed"),
  });

  const saveGroupMutation = useSaveAction({
    mutationFn: saveLocationShiftGroup,
    invalidate: [[API.locations.list.path]],
    success: (updated) => ({
      title: updated.whatsappGroupChatId ? t("settings-whatsapp.groupLinked") : t("settings-whatsapp.groupRemoved"),
      description: updated.whatsappGroupChatId
        ? t("settings-whatsapp.willNowReceiveShift", { name: String(updated.name) })
        : t("settings-whatsapp.whatsappGroupRemovedFrom", { name: String(updated.name) }),
    }),
    onSaved: () => {
      setDialogOpen(false);
    },
    errorTitle: t("settings-whatsapp.updateFailed"),
  });

  // ── Handlers ──
  function openDialog(loc: Location) {
    setEditingLocation(loc);
    setSelectedChatId(loc.whatsappGroupChatId ?? "");
    setChatSearch("");
    setDialogOpen(true);
  }
  return {
    refetchLocations,
    locError,
    apiToken,
    chatSearch,
    chatsError,
    chatsErrorDetail,
    chatsLoading,
    checkStateEnabled,
    credsDirty,
    dialogOpen,
    editingLocation,
    enabled,
    instanceId,
    instanceStateData,
    instanceStateLoading,
    locLoading,
    locations,
    openDialog,
    posSettings,
    refetchChats,
    refetchInstanceState,
    saveCredsMutation,
    saveGroupMutation,
    selectedChatId,
    setApiToken,
    setChatSearch,
    setCheckStateEnabled,
    setCredsDirty,
    setDialogOpen,
    setEnabled,
    setInstanceId,
    setSelectedChatId,
    setShowToken,
    settingsLoading,
    showToken,
    waChats,
  };
}

export function PosWhatsAppSectionCardContentSection({
  apiToken,
  credsDirty,
  enabled,
  instanceId,
  saveCredsMutation,
  setApiToken,
  setCredsDirty,
  setEnabled,
  setInstanceId,
  setShowToken,
  showToken,
}: Pick<
  ReturnType<typeof usePosWhatsAppSectionState>,
  | "apiToken"
  | "credsDirty"
  | "enabled"
  | "instanceId"
  | "saveCredsMutation"
  | "setApiToken"
  | "setCredsDirty"
  | "setEnabled"
  | "setInstanceId"
  | "setShowToken"
  | "showToken"
>) {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  return (
    <CardContent className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="pos-instance-id">{t("settings-whatsapp.instanceId")}</Label>
          <Input
            id="pos-instance-id"
            placeholder="e.g. 7105123456789"
            value={instanceId}
            onChange={(e) => {
              setInstanceId(e.target.value);
              setCredsDirty(true);
            }}
            data-testid="input-pos-instance-id"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pos-api-token">{t("settings-whatsapp.apiToken")}</Label>
          <div className="relative">
            <Input
              id="pos-api-token"
              type={showToken ? "text" : "password"}
              placeholder={t("settings-whatsapp.apiTokenFromGreen")}
              value={apiToken}
              onChange={(e) => {
                setApiToken(e.target.value);
                setCredsDirty(true);
              }}
              className="pe-10"
              data-testid="input-pos-api-token"
            />
            <ShowTokenButton showToken={showToken} setShowToken={setShowToken} />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between flex-wrap gap-3 pt-1">
        <div className="flex items-center gap-2">
          <Switch
            id="pos-wa-enabled"
            checked={enabled}
            onCheckedChange={(v) => {
              setEnabled(v);
              setCredsDirty(true);
            }}
            data-testid="switch-pos-wa-enabled"
          />
          <Label htmlFor="pos-wa-enabled" className="text-sm cursor-pointer">
            {t("settings-whatsapp.sendingEnabled")}
          </Label>
        </div>
        <Button
          size="sm"
          onClick={() => saveCredsMutation.mutate()}
          disabled={saveCredsMutation.isPending || !credsDirty}
          data-testid="button-save-pos-creds"
        >
          {saveCredsMutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
          ) : (
            <Save className="h-3.5 w-3.5 me-1.5" />
          )}
          {t("settings-whatsapp.saveCredentials")}
        </Button>
      </div>
    </CardContent>
  );
}

function ShowTokenButton({ showToken, setShowToken }: { showToken: boolean; setShowToken: (value: boolean) => void }) {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  return (
    <button
      type="button"
      aria-label={showToken ? t("settings-whatsapp.hidePassword") : t("settings-whatsapp.showPassword")}
      onClick={() => setShowToken(!showToken)}
      className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
      data-testid="button-toggle-token-visibility"
    >
      {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  );
}
