// Extracted from ./StockReportSection.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import type { SettingsMessageResult } from "./settingsTypes";
import { scheduleLabel, type Company, type Recipient, type StockSettings } from "./StockReportSectionHelpers";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog, settingsWhatsappText } from "@/i18n/catalog/settings-whatsapp";

/** What the server said about the sent reports. */
const reportsSentMessage = (data: SettingsMessageResult) => ({
  title: settingsWhatsappText("settings-whatsapp.reportsSent"),
  description: data.message || settingsWhatsappText("settings-whatsapp.done"),
});

export function useStockReportSectionState() {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  const [expanded, setExpanded] = useState(false);

  const { data: companies = [] } = useQuery<Company[]>({
    queryKey: [API.companies.list.path],
    enabled: expanded,
  });

  const { data: recipients = [] } = useQuery<Recipient[]>({
    queryKey: ["/api/whatsapp/recipients"],
    enabled: expanded,
  });

  const { data: cfg } = useQuery<StockSettings>({
    queryKey: ["/api/whatsapp/stock-settings"],
    enabled: expanded,
  });

  const groups = recipients.filter((r) => r.isGroup && r.active);

  // Local state for all editable fields
  const [companyId, setCompanyId] = useState<number | null>(null);
  const [recipientId, setRecipientId] = useState<number | null>(null);
  const [frequency, setFrequency] = useState<string | null>(null);
  const [sendHour, setSendHour] = useState<number | null>(null);
  const [sendDayOfWeek, setSendDayOfWeek] = useState<number | null>(null);

  // Resolved values (local state overrides server state)
  const rCompanyId = companyId ?? cfg?.companyId ?? null;
  const rRecipientId = recipientId ?? cfg?.recipientId ?? null;
  const rFrequency = frequency ?? cfg?.frequency ?? "daily";
  const rSendHour = sendHour ?? cfg?.sendHour ?? 18;
  const rSendDayOfWeek = sendDayOfWeek ?? cfg?.sendDayOfWeek ?? 1;

  const buildPayload = (patch?: Partial<StockSettings>) => ({
    companyId: rCompanyId,
    recipientId: rRecipientId,
    frequency: rFrequency,
    sendHour: rSendHour,
    sendDayOfWeek: rSendDayOfWeek,
    autoSend: cfg?.autoSend ?? false,
    enabled: cfg?.enabled ?? false,
    ...patch,
  });

  const saveSettings = useSaveAction({
    mutationFn: (patch?: Partial<StockSettings>) =>
      apiRequest("PUT", "/api/whatsapp/stock-settings", buildPayload(patch)),
    invalidate: [["/api/whatsapp/stock-settings"]],
    success: t("settings-whatsapp.stockReportSettingsSaved"),
    errorTitle: t("settings-whatsapp.saveFailed"),
  });

  const sendNow = useSaveAction({
    mutationFn: async (): Promise<SettingsMessageResult> => {
      const res = await apiRequest("POST", "/api/whatsapp/send-stock-report", {
        companyId: rCompanyId,
        recipientId: rRecipientId,
      });
      return res.json();
    },
    success: (data) => reportsSentMessage(data),
    errorTitle: t("settings-whatsapp.sendFailed"),
  });

  const canSend = !!(rCompanyId && rRecipientId);
  const label = scheduleLabel(cfg);
  return {
    setExpanded,
    expanded,
    companies,
    cfg,
    groups,
    setCompanyId,
    setRecipientId,
    setFrequency,
    setSendHour,
    setSendDayOfWeek,
    rCompanyId,
    rRecipientId,
    rFrequency,
    rSendHour,
    rSendDayOfWeek,
    saveSettings,
    sendNow,
    canSend,
    label,
  };
}
