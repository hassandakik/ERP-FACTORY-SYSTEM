import { useSaveAction } from "@/hooks/use-save-action";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, MessageCircle, Save, Activity } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { useToast } from "@/hooks/use-toast";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog } from "@/i18n/catalog/settings-preferences";

type ApprovalSettings = {
  userId: string | null;
  groupId: number | null;
  users: Array<{ id: string; username: string }>;
  groups: Array<{ id: number; name: string }>;
};

type DeliveryHealth = {
  delegateConfigured: boolean;
  groupConfigured: boolean;
  groupName: string | null;
  groupVisible: boolean | null;
  whatsappState: string;
  ready: boolean;
  note: string;
};

function ApproverCardHeader() {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  return (
    <div className="flex items-start gap-3">
      <div className="rounded-lg bg-brand/10 p-2.5">
        <ShieldCheck className="h-5 w-5 text-brand-soft-foreground" />
      </div>
      <div>
        <h3 className="font-semibold">{t("settings-preferences.stockTransferRevisionApprover")}</h3>
        <p className="text-sm text-muted-foreground">{t("settings-preferences.assignOnePosUser")}</p>
      </div>
    </div>
  );
}

function ApproverSelects({
  settings,
  userId,
  groupId,
  onUserChange,
  onGroupChange,
  disabled,
}: {
  settings: ApprovalSettings | undefined;
  userId: string;
  groupId: string;
  onUserChange: (value: string) => void;
  onGroupChange: (value: string) => void;
  disabled: boolean;
}) {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <label className="text-sm font-medium">{t("settings-preferences.authorizedPosUser")}</label>
        <Select value={userId} onValueChange={onUserChange} disabled={disabled}>
          <SelectTrigger data-testid="select-pos-transfer-approver">
            <SelectValue placeholder={t("settings-preferences.chooseAPosUser")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("settings-preferences.noneDisableApproval")}</SelectItem>
            {settings?.users.map((user) => (
              <SelectItem key={user.id} value={user.id}>
                {user.username}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm font-medium">
          <MessageCircle className="h-4 w-4" /> {t("settings-preferences.sendApprovedOrdersTo")}
        </label>
        <Select value={groupId} onValueChange={onGroupChange} disabled={disabled}>
          <SelectTrigger data-testid="select-pos-transfer-group">
            <SelectValue placeholder={t("settings-preferences.chooseAWhatsappGroup")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t("settings-preferences.noneConfigureLater")}</SelectItem>
            {settings?.groups.map((group) => (
              <SelectItem key={group.id} value={String(group.id)}>
                {group.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

function DeliveryHealthResult({ health }: { health: DeliveryHealth }) {
  const { t, tNode } = useModuleTranslation(settingsPreferencesCatalog);
  return (
    <div className="space-y-1 border-t pt-3 text-sm" role="status" data-testid="pos-transfer-whatsapp-health-result">
      <p
        className={
          health.ready ? "font-medium text-success-soft-foreground" : "font-medium text-warning-soft-foreground"
        }
      >
        {health.ready ? t("settings-preferences.readyForApprovalTo") : t("settings-preferences.notReadyForApproval")}
      </p>
      <p>
        {tNode("settings-preferences.whatsappGroupGroupVisible", {
          whatsappState: health.whatsappState,
          groupName: health.groupName || t("settings-preferences.notConfigured"),
          value:
            health.groupVisible === null
              ? t("settings-preferences.unverified")
              : health.groupVisible
                ? t("settings-preferences.yes")
                : t("settings-preferences.no"),
          value2: health.delegateConfigured
            ? t("settings-preferences.assigned")
            : t("settings-preferences.notAssigned"),
        })}
      </p>
      <p className="text-xs text-muted-foreground">{health.note}</p>
    </div>
  );
}

export function PosTransferApprovalSettingsCard() {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  const { selectedCompany } = useCompany();
  const { toast } = useToast();
  const [userChoice, setUserChoice] = useState<string | null>(null);
  const [groupChoice, setGroupChoice] = useState<string | null>(null);
  useEffect(() => {
    setUserChoice(null);
    setGroupChoice(null);
    setHealth(null);
  }, [selectedCompany?.id]);
  const url = "/api/settings/pos-transfer-approval";
  const key = [url, selectedCompany?.id];
  const settings = useQuery<ApprovalSettings>({
    queryKey: key,
    enabled: !!selectedCompany?.id,
    retry: false,
    queryFn: async () => {
      const response = await apiRequest("GET", url);
      return response.json();
    },
  });
  const [health, setHealth] = useState<DeliveryHealth | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const checkDelivery = async () => {
    setHealth(null);
    setCheckingHealth(true);
    try {
      const response = await apiRequest("GET", "/api/settings/pos-transfer-approval/delivery-health");
      const result: DeliveryHealth = await response.json();
      setHealth(result);
    } catch (error) {
      toast({
        title: t("settings-preferences.connectionCheckFailed"),
        description: error instanceof Error ? error.message : t("settings-preferences.connectionUnavailable"),
        variant: "destructive",
      });
    } finally {
      setCheckingHealth(false);
    }
  };
  const userId = userChoice ?? (settings.data?.userId || "none");
  const groupId = groupChoice ?? (settings.data?.groupId ? String(settings.data.groupId) : "none");
  const save = useSaveAction({
    mutationFn: async () => saveApprovalSettings(url, userId, groupId),
    invalidate: [{ queryKey: key }],
    success: {
      title: t("settings-preferences.posApprovalDelegateSaved"),
      description: t("settings-preferences.onlyTheSelectedPos"),
    },
    onSaved: () => {
      setHealth(null);
      setUserChoice(null);
      setGroupChoice(null);
    },
    errorTitle: t("settings-preferences.couldNotSave"),
  });
  // This control is for administrators; other roles receive a 403 from the API.
  if (settings.isError) return null;
  return (
    <Card className="space-y-4 p-5" data-testid="pos-transfer-delegate-settings">
      <ApproverCardHeader />
      <ApproverSelects
        settings={settings.data}
        userId={userId}
        groupId={groupId}
        onUserChange={setUserChoice}
        onGroupChange={setGroupChoice}
        disabled={settings.isLoading || save.isPending}
      />
      <p className="text-xs text-muted-foreground">{t("settings-preferences.addWhatsappGroupsFirst")}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="outline"
          onClick={voidAsync(checkDelivery)}
          disabled={checkingHealth || settings.isLoading || save.isPending}
          data-testid="check-pos-transfer-whatsapp-health"
        >
          <Activity className="me-2 h-4 w-4" />
          {checkingHealth
            ? t("settings-preferences.checkingConnection")
            : t("settings-preferences.checkWhatsappConnection")}
        </Button>
        <Button
          onClick={() => save.mutate()}
          disabled={settings.isLoading || save.isPending}
          data-testid="save-pos-transfer-approver"
        >
          <Save className="me-2 h-4 w-4" />{" "}
          {save.isPending ? t("settings-preferences.saving2") : t("settings-preferences.saveDelegate")}
        </Button>
      </div>
      {health && <DeliveryHealthResult health={health} />}
    </Card>
  );
}

async function saveApprovalSettings(url: string, userId: string, groupId: string) {
  const response = await apiRequest("PUT", url, {
    userId: userId === "none" ? null : userId,
    groupId: groupId === "none" ? null : Number(groupId),
  });
  return response.json();
}
