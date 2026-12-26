// Extracted from ./WhatsAppExportSection.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { WaSettings, Recipient, GreenChat, InstanceState } from "./WhatsAppExportSectionTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog } from "@/i18n/catalog/settings-exports";

/** Saves the main instance and its master switch. */
function useWhatsAppCredentials({
  settings,
  instanceId,
  apiToken,
}: {
  settings: WaSettings | undefined;
  instanceId: string;
  apiToken: string;
}) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const saveSettings = useSaveAction({
    mutationFn: () =>
      apiRequest("PUT", "/api/whatsapp/settings", {
        instanceId: instanceId || settings?.instanceId || "", // the ID the field shows
        apiToken,
        enabled: settings?.enabled ?? false,
      }),
    invalidate: [["/api/whatsapp/settings"]],
    success: t("settings-exports.whatsappCredentialsSaved"),
    errorTitle: t("settings-exports.saveFailed"),
  });

  const toggleEnabled = useSaveAction({
    mutationFn: (value: boolean) =>
      apiRequest("PUT", "/api/whatsapp/settings", {
        instanceId: settings?.instanceId ?? "",
        apiToken: "••••••",
        enabled: value,
      }),
    invalidate: [["/api/whatsapp/settings"]],
    errorTitle: t("settings-exports.updateFailed"),
  });
  return { saveSettings, toggleEnabled };
}

export function useWhatsAppExportSectionState() {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  const [expanded, setExpanded] = useState(false);
  const [instanceId, setInstanceId] = useState("");
  const [apiToken, setApiToken] = useState("");
  const [showGroupPicker, setShowGroupPicker] = useState(false);
  const [newChatId, setNewChatId] = useState("");
  const [newName, setNewName] = useState("");
  const [checkStateEnabled, setCheckStateEnabled] = useState(false);

  const { data: settings } = useQuery<WaSettings>({
    queryKey: ["/api/whatsapp/settings"],
    enabled: expanded,
  });

  const {
    data: instanceStateData,
    isLoading: instanceStateLoading,
    refetch: refetchInstanceState,
  } = useQuery<{ state: InstanceState }>({
    queryKey: ["/api/whatsapp/instance-state/main"],
    enabled: checkStateEnabled && expanded,
    staleTime: 10_000,
    retry: false,
  });

  const {
    data: recipients = [],
    isLoading: loadingRecipients,
    isError: recipientsError,
    refetch: refetchRecipients,
  } = useQuery<Recipient[]>({
    queryKey: ["/api/whatsapp/recipients"],
    enabled: expanded,
  });

  const {
    data: chats = [],
    isLoading: loadingChats,
    refetch: fetchChats,
  } = useQuery<GreenChat[]>({
    queryKey: ["/api/whatsapp/chats"],
    enabled: false,
  });

  const { saveSettings, toggleEnabled } = useWhatsAppCredentials({ settings, instanceId, apiToken });

  const addRecipient = useSaveAction({
    mutationFn: () => apiRequest("POST", "/api/whatsapp/recipients", { chatId: newChatId, name: newName }),
    invalidate: [["/api/whatsapp/recipients"]],
    success: t("settings-exports.recipientAdded"),
    onSaved: () => {
      setNewChatId("");
      setNewName("");
    },
    errorTitle: t("settings-exports.saveFailed"),
  });

  const addFromChat = useSaveAction({
    mutationFn: (chat: GreenChat) =>
      apiRequest("POST", "/api/whatsapp/recipients", { chatId: chat.id, name: chat.name }),
    invalidate: [["/api/whatsapp/recipients"]],
    success: t("settings-exports.addedFromGroupList"),
    errorTitle: t("settings-exports.saveFailed"),
  });

  const toggleActive = useSaveAction({
    mutationFn: ({ id, active }: { id: number; active: boolean }) =>
      apiRequest("PUT", `/api/whatsapp/recipients/${id}`, { active }),
    invalidate: [["/api/whatsapp/recipients"]],
    errorTitle: t("settings-exports.updateFailed"),
  });

  const deleteRecipient = useSaveAction({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/whatsapp/recipients/${id}`),
    invalidate: [["/api/whatsapp/recipients"]],
    success: t("settings-exports.recipientRemoved"),
    errorTitle: t("settings-exports.deleteFailed"),
  });

  const handleFetchChats = async () => {
    setShowGroupPicker(true);
    await fetchChats();
  };

  const groups = chats.filter((c) => c.type === "group" || c.id.endsWith("@g.us"));
  return {
    setExpanded,
    expanded,
    instanceId,
    setInstanceId,
    apiToken,
    setApiToken,
    showGroupPicker,
    newChatId,
    setNewChatId,
    newName,
    setNewName,
    setCheckStateEnabled,
    settings,
    refetchInstanceState,
    instanceStateLoading,
    instanceStateData,
    recipients,
    loadingRecipients,
    recipientsError,
    refetchRecipients,
    loadingChats,
    saveSettings,
    toggleEnabled,
    addRecipient,
    addFromChat,
    toggleActive,
    deleteRecipient,
    handleFetchChats,
    groups,
  };
}
