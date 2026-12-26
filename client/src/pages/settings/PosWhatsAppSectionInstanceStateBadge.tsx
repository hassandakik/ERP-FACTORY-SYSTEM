// Extracted from ./PosWhatsAppSection.tsx to keep that module under the source-size cap.
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, CheckCircle, Loader2, Moon, XCircle } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog } from "@/i18n/catalog/settings-whatsapp";

export interface Location {
  id: number;
  name: string;
  whatsappGroupChatId?: string | null;
}

export interface WaChat {
  id: string;
  name: string;
  type: string;
}

export interface PosInstanceSettings {
  instanceId: string;
  apiToken: string;
  enabled: boolean;
  hasCredentials: boolean;
}

export type InstanceState =
  | "authorized"
  | "notAuthorized"
  | "sleepMode"
  | "starting"
  | "yellowCard"
  | "blocked"
  | "suspended"
  | "invalidCredentials"
  | "notConfigured"
  | "unknown";

/** Shown while the connection is checked. */
function CheckingBadge() {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  return (
    <Badge variant="secondary" className="gap-1" data-testid="badge-instance-state">
      <Loader2 className="h-3 w-3 animate-spin" />
      {t("settings-whatsapp.checking")}
    </Badge>
  );
}

export function InstanceStateBadge({ state, loading }: { state: InstanceState | undefined; loading: boolean }) {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  if (loading) {
    return <CheckingBadge />;
  }
  if (!state) return null;
  if (state === "authorized") {
    return (
      <Badge
        variant="secondary"
        className="gap-1 text-success-soft-foreground bg-success-soft"
        data-testid="badge-instance-state"
      >
        <CheckCircle className="h-3 w-3" />
        {t("settings-whatsapp.authorized")}
      </Badge>
    );
  }
  if (state === "sleepMode") {
    return (
      <Badge
        variant="secondary"
        className="gap-1 text-warning-soft-foreground bg-warning-soft"
        data-testid="badge-instance-state"
      >
        <Moon className="h-3 w-3" />
        {t("settings-whatsapp.sleepingMessagesWonT")}
      </Badge>
    );
  }
  if (state === "notAuthorized") {
    return (
      <Badge
        variant="secondary"
        className="gap-1 text-destructive-soft-foreground bg-destructive-soft"
        data-testid="badge-instance-state"
      >
        <XCircle className="h-3 w-3" />
        {t("settings-whatsapp.notAuthorizedScanQr")}
      </Badge>
    );
  }
  if (state === "blocked" || state === "suspended" || state === "invalidCredentials") {
    const label = {
      blocked: t("settings-whatsapp.whatsappBlocked"),
      suspended: t("settings-whatsapp.sendingSuspended"),
      invalidCredentials: t("settings-whatsapp.invalidApiCredentials"),
    }[state];
    return (
      <Badge
        variant="secondary"
        className="gap-1 text-destructive-soft-foreground bg-destructive-soft"
        data-testid="badge-instance-state"
      >
        <XCircle className="h-3 w-3" />
        {label}
      </Badge>
    );
  }
  if (state === "yellowCard") {
    return (
      <Badge
        variant="secondary"
        className="gap-1 text-warning-soft-foreground bg-warning-soft"
        data-testid="badge-instance-state"
      >
        <AlertTriangle className="h-3 w-3" />
        {t("settings-whatsapp.warningAccountAtRisk")}
      </Badge>
    );
  }
  if (state === "starting") {
    return (
      <Badge variant="info" className="gap-1" data-testid="badge-instance-state">
        <Loader2 className="h-3 w-3 animate-spin" />
        {t("settings-whatsapp.startingUp")}
      </Badge>
    );
  }
  if (state === "notConfigured") {
    return (
      <Badge variant="secondary" className="gap-1" data-testid="badge-instance-state">
        <XCircle className="h-3 w-3 text-muted-foreground" />
        {t("settings-whatsapp.notConfigured")}
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="gap-1" data-testid="badge-instance-state">
      <XCircle className="h-3 w-3 text-muted-foreground" />
      {t("settings-whatsapp.unknown")}
    </Badge>
  );
}
