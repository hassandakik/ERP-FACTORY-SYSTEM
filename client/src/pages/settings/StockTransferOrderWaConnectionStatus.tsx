import type { UseQueryResult } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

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
  if (isFetching) return "Checking main WhatsApp…";
  if (state === "authorized") return "Main WhatsApp authorized";
  if (state === "invalidCredentials") return "Main credentials rejected (401/403)";
  if (state === "notAuthorized") return "Main WhatsApp disconnected";
  return state ? "Main WhatsApp unavailable: " + state : "Main connection not verified";
}

/** What GREEN API reported about its callback destination, bearer and notification types. */
function WebhookProviderChecks({ readiness }: { readiness: WebhookReadiness }) {
  return (
    <>
      <p>
        Callback URL: {readiness.endpointMatches ? "Correct ERP endpoint" : "Different or missing endpoint"}
        {readiness.webhookHost ? " (host: " + readiness.webhookHost + ")" : ""}
      </p>
      <p>Callback bearer: {readiness.tokenMatches ? "Matches ERP" : "Does not match ERP"}</p>
      <p>Incoming notifications: {readiness.incomingWebhookEnabled ? "Enabled" : "Disabled"}</p>
      <p>Outgoing phone notifications: {readiness.outgoingPhoneWebhookEnabled ? "Enabled" : "Disabled"}</p>
      <p>
        Authorized approval number is the linked GREEN API phone:{" "}
        {readiness.selfApprovalAccount
          ? "Yes (outgoing phone notifications required)"
          : "No (incoming notifications required)"}
      </p>
    </>
  );
}

/** Live authorization state of the main WhatsApp instance used for Stock Transfer Order approvals. */
export function MainConnectionStatus({ mainConnection }: { mainConnection: UseQueryResult<{ state: string }> }) {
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
        Check main WhatsApp
      </Button>
      {mainConnection.data?.state && mainConnection.data.state !== "authorized" && (
        <p className="text-xs text-warning-soft-foreground">
          {mainConnection.data.state === "invalidCredentials"
            ? "GREEN API rejected the main instance ID or API token. Update MAIN credentials in Settings → Export Center → Daily Export → WhatsApp Export, then check status. The POS instance is separate."
            : "The main WhatsApp instance is not authorized. Reconnect it in GREEN API, then check status before requesting an approval."}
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
  return (
    <div className="rounded-lg border p-3 space-y-2" data-testid="sto-wa-webhook-readiness">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-sm">GREEN API callback verification</p>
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
          Verify webhook
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Saving the ERP token alone does not configure GREEN API notifications. This checks its actual callback
        destination, bearer and message type without changing settings.
      </p>
      {webhookReadiness.data && (
        <div className="text-sm space-y-1" data-testid="sto-wa-webhook-results">
          <p className={webhookReadiness.data.ready ? "text-success-soft-foreground" : "text-warning-soft-foreground"}>
            {webhookReadiness.data.ready ? "Callback configuration matches" : "Callback not ready"}:{" "}
            {webhookReadiness.data.message}
          </p>
          {webhookReadiness.data.providerChecked && <WebhookProviderChecks readiness={webhookReadiness.data} />}
          {!webhookReadiness.data.ready && (
            <p className="text-xs text-muted-foreground">
              GREEN API must send callbacks to this ERP's /api/stock-transfer-order/wa-approval/webhook with the
              matching Bearer token. If another webhook URL exists, preserve it through a verified fan-out instead of
              overwriting other integrations.
            </p>
          )}
        </div>
      )}
      {webhookReadiness.isError && (
        <p className="text-xs text-destructive">Could not read GREEN API webhook settings.</p>
      )}
    </div>
  );
}
