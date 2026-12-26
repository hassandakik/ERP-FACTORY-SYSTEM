/** Stock Transfer Order WhatsApp approval settings. No ordinary transfer settings are affected. */
import { useSaveAction } from "@/hooks/use-save-action";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, Loader2, Save } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  MainConnectionStatus,
  WebhookReadinessPanel,
  type WebhookReadiness,
} from "./StockTransferOrderWaConnectionStatus";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog } from "@/i18n/catalog/settings-whatsapp";

const endpoint = "/api/stock-transfer-order/wa-approval/settings";

export type StockTransferOrderWaSettings = {
  settings: { enabled: boolean; approvalGroupChatId: string | null; authorizedPhoneE164: string | null };
  connected: boolean;
  webhookConfigured: boolean;
  executionEnabled: boolean;
  deliveryEnabled: boolean;
  canConfigure: boolean;
  groups: Array<{ id: number; name: string; chatId: string }>;
  destinations: Array<{ id: number; name: string; chatId: string | null; enabled: boolean }>;
};
/** Saves one destination's WhatsApp recipient and refreshes the approval settings. */
function useSaveDestinationRecipient(
  destination: StockTransferOrderWaSettings["destinations"][number],
  chatId: string,
  enabled: boolean
) {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  return useSaveAction({
    mutationFn: async () => {
      const response = await apiRequest("PUT", "/api/stock-transfer-order/wa-approval/destinations/" + destination.id, {
        chatId: chatId.trim(),
        enabled,
      });
      return response.json();
    },
    invalidate: [[endpoint]],
    success: t("settings-whatsapp.recipientSaved", { name: destination.name }),
    errorTitle: t("settings-whatsapp.couldNotSaveDestination"),
  });
}
function DestinationRecipient({
  destination,
  groups,
  canConfigure,
}: {
  destination: StockTransferOrderWaSettings["destinations"][number];
  groups: StockTransferOrderWaSettings["groups"];
  canConfigure: boolean;
}) {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  const [chatId, setChatId] = useState(destination.chatId || "");
  const [enabled, setEnabled] = useState(destination.enabled);
  useEffect(() => {
    setChatId(destination.chatId || "");
    setEnabled(destination.enabled);
  }, [destination.id, destination.chatId, destination.enabled]);
  const save = useSaveDestinationRecipient(destination, chatId, enabled);
  return (
    <div className="rounded-lg border p-3 space-y-2" data-testid={"sto-wa-destination-" + destination.id}>
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium text-sm">{destination.name}</span>
        <div className="flex items-center gap-2">
          <Label className="text-xs" htmlFor={"sto-wa-dest-enable-" + destination.id}>
            {t("settings-whatsapp.enabled")}
          </Label>
          <Switch
            id={"sto-wa-dest-enable-" + destination.id}
            checked={enabled}
            disabled={!canConfigure}
            onCheckedChange={setEnabled}
          />
        </div>
      </div>
      <Select
        value={groups.some((g) => g.chatId === chatId) ? chatId : ""}
        disabled={!canConfigure}
        onValueChange={setChatId}
      >
        <SelectTrigger aria-label={t("settings-whatsapp.selectSavedWhatsappGroup")}>
          <SelectValue placeholder={t("settings-whatsapp.selectSavedWhatsappGroup")} />
        </SelectTrigger>
        <SelectContent>
          {groups.map((g) => (
            <SelectItem key={g.id} value={g.chatId}>
              {g.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        value={chatId}
        disabled={!canConfigure}
        onChange={(e) => setChatId(e.target.value)}
        placeholder={t("settings-whatsapp.whatsappGroupIdOr")}
        aria-label={t("settings-whatsapp.recipientFor", { name: destination.name })}
      />
      <Button
        size="sm"
        variant="outline"
        disabled={!canConfigure || save.isPending || !chatId.trim()}
        onClick={() => save.mutate()}
      >
        {save.isPending ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <Save className="me-2 h-4 w-4" />}
        {t("settings-whatsapp.saveRecipient")}
      </Button>
    </div>
  );
}
export function StockTransferOrderApprovalSettings() {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  const { selectedCompany } = useCompany();
  const [enabled, setEnabled] = useState(false);
  const [group, setGroup] = useState("");
  const [phone, setPhone] = useState("");
  const settings = useQuery<StockTransferOrderWaSettings>({
    queryKey: [endpoint, selectedCompany?.id],
    queryFn: async () => (await apiRequest("GET", endpoint)).json(),
    enabled: !!selectedCompany?.id,
  });
  const buildUseQueryInput = () => ({
    queryKey: ["/api/whatsapp/instance-state/main", selectedCompany?.id],
    queryFn: async () => (await apiRequest("GET", "/api/whatsapp/instance-state/main")).json(),
    enabled: !!selectedCompany?.id && !!settings.data?.connected,
    staleTime: 15_000,
    retry: false,
  });
  const mainConnection = useQuery<{ state: string }>(buildUseQueryInput());
  const webhookReadiness = useQuery<WebhookReadiness>({
    queryKey: ["/api/stock-transfer-order/wa-approval/webhook-readiness", selectedCompany?.id],
    queryFn: async () => (await apiRequest("GET", "/api/stock-transfer-order/wa-approval/webhook-readiness")).json(),
    enabled: false,
    retry: false,
  });
  useEffect(() => {
    if (!settings.data) return;
    setEnabled(settings.data.settings.enabled);
    setGroup(settings.data.settings.approvalGroupChatId || "");
    setPhone(settings.data.settings.authorizedPhoneE164 || "");
  }, [settings.data]);
  const save = useSaveAction({
    mutationFn: async () => {
      const response = await apiRequest("PUT", endpoint, {
        enabled,
        approvalGroupChatId: group,
        authorizedPhoneE164: phone.trim(),
      });
      return response.json();
    },
    invalidate: [[endpoint]],
    success: t("settings-whatsapp.stockTransferOrderApproval"),
    errorTitle: t("settings-whatsapp.approvalSettingsNotSaved"),
  });
  const renderLoader2 = () => (
    <Button
      disabled={!settings.data?.canConfigure || save.isPending || (enabled && (!group || !phone.trim()))}
      onClick={() => save.mutate()}
      data-testid="sto-wa-save-settings"
    >
      {save.isPending ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <Save className="me-2 h-4 w-4" />}
      {t("settings-whatsapp.saveApprovalSettings")}
    </Button>
  );
  const resolveVariant = () => (settings.data?.connected ? "secondary" : "outline");
  const resolveSettingsConnectedMainCredentials = () =>
    settings.data?.connected
      ? t("settings-whatsapp.mainCredentialsSaved")
      : t("settings-whatsapp.mainWhatsappNotConfigured");
  const resolveSettingsWebhookConfiguredErp = () =>
    settings.data?.webhookConfigured
      ? t("settings-whatsapp.erpWebhookTokenSaved")
      : t("settings-whatsapp.erpWebhookTokenMissing");
  const resolveSettingsDeliveryEnabledFinal = () =>
    settings.data?.deliveryEnabled
      ? t("settings-whatsapp.finalExcelDeliveryWorker")
      : t("settings-whatsapp.finalExcelDeliveryPaused");
  const resolveSettingsExecutionEnabledAutomatic = () =>
    settings.data?.executionEnabled
      ? t("settings-whatsapp.automaticBatchApprovalProcesso")
      : t("settings-whatsapp.automaticBatchApprovalProcesso2");
  return (
    <Card data-testid="stock-transfer-order-wa-approval-settings">
      <ApprovalHeader />
      <CardContent className="space-y-4">
        {settings.isError ? (
          <p className="text-sm text-destructive">{t("settings-whatsapp.couldNotLoadApproval")}</p>
        ) : settings.isLoading ? (
          <p className="text-sm text-muted-foreground">{t("settings-whatsapp.loadingApprovalSettings")}</p>
        ) : (
          <>
            <Badge variant={resolveVariant()}>{resolveSettingsConnectedMainCredentials()}</Badge>
            {settings.data?.connected && <MainConnectionStatus mainConnection={mainConnection} />}
            <Badge variant={settings.data?.webhookConfigured ? "secondary" : "outline"}>
              {resolveSettingsWebhookConfiguredErp()}
            </Badge>
            <WebhookReadinessPanel webhookReadiness={webhookReadiness} canConfigure={!!settings.data?.canConfigure} />
            <Badge variant={settings.data?.executionEnabled ? "secondary" : "outline"}>
              {resolveSettingsExecutionEnabledAutomatic()}
            </Badge>
            <Badge variant={settings.data?.deliveryEnabled ? "secondary" : "outline"}>
              {resolveSettingsDeliveryEnabledFinal()}
            </Badge>
            {!settings.data?.webhookConfigured && (
              <p className="text-xs text-warning-soft-foreground">{t("settings-whatsapp.setStoWaGreen")}</p>
            )}
            <div className="flex items-center justify-between rounded-lg border px-3 py-2">
              <Label htmlFor="sto-wa-enabled">{t("settings-whatsapp.enableRequestingStockTransfer")}</Label>
              <Switch
                id="sto-wa-enabled"
                checked={enabled}
                disabled={!settings.data?.canConfigure}
                onCheckedChange={setEnabled}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sto-wa-group">{t("settings-whatsapp.whatsappApprovalGroup")}</Label>
              <Select value={group} disabled={!settings.data?.canConfigure} onValueChange={setGroup}>
                <SelectTrigger id="sto-wa-group" data-testid="sto-wa-approval-group">
                  <SelectValue placeholder={t("settings-whatsapp.chooseALinkedWhatsapp")} />
                </SelectTrigger>
                <SelectContent>
                  {(settings.data?.groups || []).map((g) => (
                    <SelectItem key={g.id} value={g.chatId}>
                      {g.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="sto-wa-authorized-phone">{t("settings-whatsapp.authorizedWhatsappNumberIntern")}</Label>
              <Input
                id="sto-wa-authorized-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={t("settings-whatsapp.t961xxxxxxxx")}
                disabled={!settings.data?.canConfigure}
                data-testid="sto-wa-authorized-phone"
              />
            </div>
            {renderLoader2()}
            <div className="space-y-2">
              <h4 className="font-medium text-sm">{t("settings-whatsapp.destinationWhatsappRecipients")}</h4>
              <p className="text-xs text-muted-foreground">{t("settings-whatsapp.afterFullBatchApproval")}</p>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">{notificationDestinations(settings)}</div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
function notificationDestinations(
  settings: import("@tanstack/react-query").UseQueryResult<StockTransferOrderWaSettings, Error>
) {
  return (settings.data?.destinations || []).map((destination) => (
    <DestinationRecipient
      key={destination.id}
      destination={destination}
      groups={settings.data?.groups || []}
      canConfigure={!!settings.data?.canConfigure}
    />
  ));
}

function ApprovalHeader() {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  return (
    <CardHeader className="space-y-1">
      <CardTitle className="flex items-center gap-2 text-base">
        <ShieldCheck className="h-4 w-4 text-success-soft-foreground" />{" "}
        {t("settings-whatsapp.stockTransferOrderWhatsapp")}
      </CardTitle>
      <CardDescription>{t("settings-whatsapp.configureTheApprovalGroup")}</CardDescription>
    </CardHeader>
  );
}
