import { useQuery } from "@tanstack/react-query";
import { Bot } from "lucide-react";
import { Card } from "@/components/ui/card";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { SectionHeading } from "@/components/ui/section-heading";
import { Switch } from "@/components/ui/switch";
import { settingsAiAssistantCatalog } from "@/i18n/catalog/settings-ai-assistant";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { AI_CONNECTOR_API, type AiConnectorOverview } from "@/lib/api/aiConnector";
import { formatDateTime } from "@/lib/format/dates";
import { AiAssistantInstructions } from "./AiAssistantInstructions";
import { AiAssistantPeople } from "./AiAssistantPeople";
import { useAiConnectorChanges } from "./useAiConnectorChanges";

/** Settings, AI assistant: the main switch, how to connect, and who may. */
export default function AiAssistantSection() {
  const { t } = useModuleTranslation(settingsAiAssistantCatalog);
  const { data, isError, refetch } = useQuery<AiConnectorOverview>({ queryKey: [AI_CONNECTOR_API.overview.path] });
  const { mainSwitch, access, PasswordConfirmationDialog } = useAiConnectorChanges();

  if (isError)
    return (
      <ErrorState
        title={t("settings-ai-assistant.loadFailed")}
        onAction={() => void refetch()}
        actionLabel={t("settings-ai-assistant.tryAgain")}
      />
    );
  if (!data) return <LoadingState />;
  const ready = data.status === "ready";

  return (
    <div className="space-y-6" data-testid="settings-ai-assistant">
      <div>
        <SectionHeading>
          <Bot className="h-6 w-6" />
          {t("settings-ai-assistant.title")}
        </SectionHeading>
        <p className="mt-1 text-muted-foreground">{t("settings-ai-assistant.intro")}</p>
        <p className="text-muted-foreground">{t("settings-ai-assistant.privacy")}</p>
      </div>
      {ready ? (
        <Card className="flex items-center justify-between gap-4 p-4">
          <div>
            <label htmlFor="ai-connector-switch" className="font-semibold">
              {t("settings-ai-assistant.switchLabel")}
            </label>
            <p className="text-sm text-muted-foreground">{t("settings-ai-assistant.switchHelp")}</p>
            {data.changedAt && (
              <p className="text-sm text-muted-foreground">
                {t("settings-ai-assistant.lastChanged", { date: formatDateTime(data.changedAt) })}
              </p>
            )}
          </div>
          <Switch
            id="ai-connector-switch"
            checked={data.enabled}
            disabled={mainSwitch.isPending}
            onCheckedChange={(enabled) => mainSwitch.mutate(enabled)}
            data-testid="switch-ai-connector"
          />
        </Card>
      ) : (
        <p role="status">{t("settings-ai-assistant.stopped")}</p>
      )}
      {data.address && <AiAssistantInstructions address={data.address} clientIds={data.clientIds} />}
      <AiAssistantPeople
        people={data.people}
        disabled={!ready || access.isPending}
        onChange={(change) => access.mutate(change)}
      />
      {PasswordConfirmationDialog}
    </div>
  );
}
