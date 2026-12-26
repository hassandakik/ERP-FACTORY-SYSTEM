import type { UseQueryResult } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog, settingsWhatsappText } from "@/i18n/catalog/settings-whatsapp";

export type WebhookReadiness = {
  ready: boolean;
  mainConfigured: boolean;
  providerChecked: boolean;
  webhookUrlConfigured?: boolean;
  endpointMatches?: boolean;
  webhookHost?: string | null;
  tokenMatches?: boolean;
  incomingWebhookEnabled?: boolean;
  outgoingPhoneWebhookEnabled?: boolean;
  selfApprovalAccount?: boolean;
  expectedPath?: string;
  message: string;
};

function mainConnectionLabel(isFetching: boolean, state: string | undefined): string {
  if (isFetching) return settingsWhatsappText("settings-whatsapp.checkingMainWhatsapp");
  if (state === "authorized") return settingsWhatsappText("settings-whatsapp.mainWhatsappAuthorized");
  if (state === "invalidCredentials") return settingsWhatsappText("settings-whatsapp.mainCredentialsRejected401");
  if (state === "notAuthorized") return settingsWhatsappText("settings-whatsapp.mainWhatsappDisconnected");
  return state
    ? settingsWhatsappText("settings-whatsapp.mainUnavailable", { state })
    : settingsWhatsappText("settings-whatsapp.mainConnectionNotVerified");
}

/** What GREEN API reported about its callback destination, bearer and notification types. */
function WebhookProviderChecks({ readiness }: { readiness: WebhookReadiness }) {
  const { t, tNode } = useModuleTranslation(settingsWhatsappCatalog);
  return (
    <>
      <p>
        {tNode("settings-whatsapp.callbackUrl", {
          value: readiness.endpointMatches
            ? t("settings-whatsapp.correctErpEndpoint")
            : t("settings-whatsapp.differentOrMissingEndpoint"),
          value2: readiness.webhookHost ? t("settings-whatsapp.webhookHost", { host: readiness.webhookHost }) : "",
        })}
      </p>
      <p>
        {tNode("settings-whatsapp.callbackBearer", {
          value: readiness.tokenMatches ? t("settings-whatsapp.matchesErp") : t("settings-whatsapp.doesNotMatchErp"),
        })}
      </p>
      <p>
        {tNode("settings-whatsapp.incomingNotifications", {
          value: readiness.incomingWebhookEnabled ? t("settings-whatsapp.enabled") : t("settings-whatsapp.disabled"),
        })}
      </p>
      <p>
        {tNode("settings-whatsapp.outgoingPhoneNotifications", {
          value: readiness.outgoingPhoneWebhookEnabled
            ? t("settings-whatsapp.enabled")
            : t("settings-whatsapp.disabled"),
        })}
      </p>
      <p>
        {tNode("settings-whatsapp.authorizedApprovalNumberIs", {
          value: readiness.selfApprovalAccount
            ? t("settings-whatsapp.yesOutgoingPhoneNotifications")
            : t("settings-whatsapp.noIncomingNotificationsRequire"),
        })}
      </p>
    </>
  );
}

/** Live authorization state of the main WhatsApp instance used for Stock Transfer Order approvals. */
export function MainConnectionStatus({ mainConnection }: { mainConnection: UseQueryResult<{ state: string }> }) {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  return (
    <>
      <Badge variant={mainConnection.data?.state === "authorized" ? "secondary" : "outline"}>
        {mainConnectionLabel(mainConnection.isFetching, mainConnection.data?.state)}
      </Badge>
      <Button
        size="sm"
        variant="outline"
        disabled={mainConnection.isFetching}
        onClick={() => {
          void mainConnection.refetch();
        }}
        data-testid="sto-wa-check-main-connection"
      >
        {mainConnection.isFetching ? <Loader2 className="h-4 w-4 me-2 animate-spin" /> : null}
        {t("settings-whatsapp.checkMainWhatsapp")}
      </Button>
      {mainConnection.data?.state && mainConnection.data.state !== "authorized" && (
        <p className="text-xs text-warning-soft-foreground">
          {mainConnection.data.state === "invalidCredentials"
            ? t("settings-whatsapp.greenApiRejectedThe")
            : t("settings-whatsapp.theMainWhatsappInstance")}
        </p>
      )}
    </>
  );
}

/** Read-only check of the GREEN API callback configuration for Stock Transfer Order approvals. */
export function WebhookReadinessPanel({
  webhookReadiness,
  canConfigure,
}: {
  webhookReadiness: UseQueryResult<WebhookReadiness>;
  canConfigure: boolean;
}) {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  return (
    <div className="rounded-lg border p-3 space-y-2" data-testid="sto-wa-webhook-readiness">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-sm">{t("settings-whatsapp.greenApiCallbackVerification")}</p>
        <Button
          variant="outline"
          size="sm"
          disabled={!canConfigure || webhookReadiness.isFetching}
          onClick={() => {
            void webhookReadiness.refetch();
          }}
          data-testid="sto-wa-verify-green-webhook"
        >
          {webhookReadiness.isFetching && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
          {t("settings-whatsapp.verifyWebhook")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("settings-whatsapp.savingTheErpToken")}</p>
      {webhookReadiness.data && (
        <div className="text-sm space-y-1" data-testid="sto-wa-webhook-results">
          <p className={webhookReadiness.data.ready ? "text-success-soft-foreground" : "text-warning-soft-foreground"}>
            {webhookReadiness.data.ready
              ? t("settings-whatsapp.callbackConfigurationMatches")
              : t("settings-whatsapp.callbackNotReady")}
            : {webhookReadiness.data.message}
          </p>
          {webhookReadiness.data.providerChecked && <WebhookProviderChecks readiness={webhookReadiness.data} />}
          {!webhookReadiness.data.ready && (
            <p className="text-xs text-muted-foreground">{t("settings-whatsapp.greenApiMustSend")}</p>
          )}
        </div>
      )}
      {webhookReadiness.isError && (
        <p className="text-xs text-destructive">{t("settings-whatsapp.couldNotReadGreen")}</p>
      )}
    </div>
  );
}
