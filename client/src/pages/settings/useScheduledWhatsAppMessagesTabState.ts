// Extracted from ./ScheduledWhatsAppMessagesTab.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import { useEffect, useState } from "react";
import { useCompany } from "@/contexts/CompanyContext";
import { useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { blankForm, type Schedule, type Group, type Delivery, type Form } from "./ScheduledWhatsAppMessagesTabHelpers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog } from "@/i18n/catalog/settings-whatsapp";

function formFromSchedule(item: Schedule): Form {
  return {
    title: item.title,
    message: item.message,
    timezone: item.timezone,
    weeklyTimes: { ...item.weeklyTimes },
    startDate: item.startDate,
    endDate: item.endDate,
    enabled: item.enabled,
    recipientIds: [...item.recipientIds],
  };
}

export function useScheduledWhatsAppMessagesTabState() {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?.id;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(blankForm);
  const [editorOpen, setEditorOpen] = useState(false);
  const {
    data: schedules = [],
    isLoading: loading,
    isError: schedulesError,
    refetch: refetchSchedules,
  } = useQuery<Schedule[]>({
    queryKey: ["/api/whatsapp/message-schedules", companyId],
    enabled: !!companyId,
  });
  const { data: whatsappSettings } = useQuery<{ enabled: boolean; hasCredentials: boolean }>({
    queryKey: ["/api/whatsapp/settings"],
    enabled: !!companyId,
  });
  const { data: recipients = [] } = useQuery<Group[]>({
    queryKey: ["/api/whatsapp/recipients", companyId],
    enabled: !!companyId,
  });
  const { data: history = [] } = useQuery<Delivery[]>({
    queryKey: ["/api/whatsapp/message-schedules/history", companyId],
    enabled: !!companyId,
    refetchInterval: 60000,
  });
  useEffect(() => {
    setEditorOpen(false);
    setEditingId(null);
    setForm(blankForm());
  }, [companyId]);

  const groups = recipients.filter((r) => r.active && r.isGroup);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["/api/whatsapp/message-schedules"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/whatsapp/message-schedules/history"] });
  };
  const save = useSaveAction({
    mutationFn: async (payload: { id?: string; values: Form }) =>
      apiRequest(
        payload.id ? "PUT" : "POST",
        payload.id ? "/api/whatsapp/message-schedules/" + payload.id : "/api/whatsapp/message-schedules",
        payload.values
      ),
    success: t("settings-whatsapp.whatsappMessageScheduleSaved"),
    onSaved: () => {
      refresh();
      setEditorOpen(false);
      setEditingId(null);
      setForm(blankForm());
    },
    errorTitle: t("settings-whatsapp.unableToSave"),
  });
  const remove = useSaveAction({
    mutationFn: (id: string) => apiRequest("DELETE", "/api/whatsapp/message-schedules/" + id),
    success: t("settings-whatsapp.scheduleDeleted"),
    onSaved: () => {
      refresh();
    },
    errorTitle: t("settings-whatsapp.unableToDelete"),
  });

  const beginNew = () => {
    setForm(blankForm());
    setEditingId(null);
    setEditorOpen(true);
  };
  const beginEdit = (item: Schedule) => {
    setEditingId(item.id);
    setForm(formFromSchedule(item));
    setEditorOpen(true);
  };
  const setField = <K extends keyof Form>(key: K, value: Form[K]) => setForm((old) => ({ ...old, [key]: value }));
  const submit = () => {
    if (!form.title.trim() || !form.message.trim()) {
      toast({ title: t("settings-whatsapp.enterATitleAnd"), variant: "destructive" });
      return;
    }
    if (!Object.keys(form.weeklyTimes).length || !form.recipientIds.length) {
      toast({ title: t("settings-whatsapp.selectAtLeastOne"), variant: "destructive" });
      return;
    }
    save.mutate({ id: editingId || undefined, values: form });
  };
  return {
    companyId,
    editingId,
    form,
    setForm,
    editorOpen,
    setEditorOpen,
    loading,
    schedulesError,
    schedules,
    refetchSchedules,
    whatsappSettings,
    recipients,
    history,
    groups,
    save,
    remove,
    beginNew,
    beginEdit,
    setField,
    submit,
  };
}
