// Extracted from ./ContainersWhatsAppSection.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { ContainersWaSettings, GreenChat } from "./ContainersWhatsAppSectionTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog } from "@/i18n/catalog/settings-whatsapp";

export function useContainersWhatsAppSectionState() {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  const { toast } = useToast();
  const [expanded, setExpanded] = useState(false);
  const [groupChatId, setGroupChatId] = useState("");
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduleHour, setScheduleHour] = useState(8);
  const [showGroupPicker, setShowGroupPicker] = useState(false);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [chats, setChats] = useState<GreenChat[]>([]);

  const { data: settings, isLoading } = useQuery<ContainersWaSettings>({
    queryKey: ["/api/git/containers-wa-settings"],
    enabled: expanded,
  });

  useEffect(() => {
    if (settings) {
      setGroupChatId(settings.groupChatId);
      setScheduleEnabled(settings.scheduleEnabled);
      setScheduleHour(settings.scheduleHour);
    }
  }, [settings]);

  const saveMutation = useSaveAction({
    mutationFn: () =>
      apiRequest("PATCH", "/api/git/containers-wa-settings", {
        groupChatId,
        scheduleEnabled,
        scheduleHour,
      }),
    invalidate: [["/api/git/containers-wa-settings"]],
    success: t("settings-whatsapp.containersWhatsappSettingsSave"),
    errorTitle: t("settings-whatsapp.saveFailed"),
  });

  const testSendMutation = useSaveAction({
    mutationFn: () => apiRequest("POST", "/api/git/send-containers-whatsapp", {}),
    success: { title: t("settings-whatsapp.sent"), description: t("settings-whatsapp.containerReportPdfSent") },
    errorTitle: t("settings-whatsapp.sendFailed"),
  });
  return {
    toast,
    setExpanded,
    expanded,
    groupChatId,
    setGroupChatId,
    scheduleEnabled,
    setScheduleEnabled,
    scheduleHour,
    setScheduleHour,
    setShowGroupPicker,
    showGroupPicker,
    setChatsLoading,
    chatsLoading,
    setChats,
    chats,
    settings,
    isLoading,
    saveMutation,
    testSendMutation,
  };
}
