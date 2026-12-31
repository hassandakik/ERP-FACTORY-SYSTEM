import { getErrorDetails } from "@shared/errorUtils";
import { settingsAiAssistantCatalog } from "@/i18n/catalog/settings-ai-assistant";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { usePasswordConfirmedAction } from "@/hooks/use-password-confirmed-action";
import { useSaveAction } from "@/hooks/use-save-action";
import { AI_CONNECTOR_API } from "@/lib/api/aiConnector";
import { apiRequest } from "@/lib/queryClient";

export interface AccessChange {
  employeeId: string;
  enabled: boolean;
}

/** False: the server asks for the password first, and nothing has changed yet. */
async function send(path: string, body: object): Promise<boolean> {
  try {
    await apiRequest("POST", path, body);
    return true;
  } catch (error) {
    if (getErrorDetails(error).code === "SESSION_PASSWORD_CONFIRMATION_REQUIRED") return false;
    throw error;
  }
}

/** The main switch and one person's access. Turning on asks for the password; turning off never does. */
export function useAiConnectorChanges() {
  const { t } = useModuleTranslation(settingsAiAssistantCatalog);
  const { requestPasswordConfirmation, PasswordConfirmationDialog } = usePasswordConfirmedAction();
  const shared = {
    invalidate: [[AI_CONNECTOR_API.overview.path]],
    errorTitle: t("settings-ai-assistant.saveFailed"),
  };
  const mainSwitch = useSaveAction<boolean, boolean>({
    ...shared,
    mutationFn: (enabled) => send(AI_CONNECTOR_API.switch.path, { enabled }),
    success: (saved, enabled) =>
      saved ? t(enabled ? "settings-ai-assistant.switchedOn" : "settings-ai-assistant.switchedOff") : undefined,
    onSaved: (saved, enabled) => {
      if (!saved) requestPasswordConfirmation(() => mainSwitch.mutate(enabled), t("settings-ai-assistant.switchLabel"));
    },
  });
  const access = useSaveAction<boolean, AccessChange>({
    ...shared,
    mutationFn: (change) => send(AI_CONNECTOR_API.access.path, change),
    success: (saved, { enabled }) =>
      saved ? t(enabled ? "settings-ai-assistant.accessOn" : "settings-ai-assistant.accessOff") : undefined,
    onSaved: (saved, change) => {
      if (!saved) requestPasswordConfirmation(() => access.mutate(change), t("settings-ai-assistant.access"));
    },
  });
  return { mainSwitch, access, PasswordConfirmationDialog };
}
