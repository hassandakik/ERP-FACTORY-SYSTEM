// Extracted from ./PropertiesWhatsAppStatement.tsx
import { saveErrorToast } from "@/lib/saveErrorToast";
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { useToast } from "@/hooks/use-toast";
import { apiRequestPrivileged } from "@/lib/queryClient";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog, accountsText } from "@/i18n/catalog/accounts";
import { refreshLists, refreshListsAndWait } from "@/lib/refreshGroups";

export interface PropertiesWaSettings {
  chatId: string;
  enabled: boolean;
  frequency: "daily" | "weekly" | "monthly";
  sendTime: string;
  dayOfWeek: number;
  dayOfMonth: number;
  timezone: string;
  periodMode: "current_month" | "previous_month";
}

interface WhatsAppChat {
  id: string;
  name: string;
  type: string;
}

interface Delivery {
  mode: "manual" | "scheduled";
  chat_id: string;
  from_date: string | null;
  to_date: string | null;
  status: string;
  error: string | null;
  created_at: string;
}

const defaults: PropertiesWaSettings = {
  chatId: "",
  enabled: false,
  frequency: "monthly",
  sendTime: "09:00",
  dayOfWeek: 1,
  dayOfMonth: 1,
  timezone: "Asia/Beirut",
  periodMode: "previous_month",
};

const statementSchema = z.object({ draft: z.custom<PropertiesWaSettings>(), newPhone: z.string() });

async function jsonRequest(url: string, method = "GET", body?: unknown) {
  // All state-changing requests use the shared CSRF-aware transport and never
  // enter an offline write queue (WhatsApp sends must not replay later).
  const response =
    method === "GET" ? await fetch(url, { credentials: "include" }) : await apiRequestPrivileged(method, url, body);
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(data?.message || accountsText("accounts.whatsappRequestFailed", { status: response.status }));
  return data;
}

export function usePropertiesWhatsAppStatementState(
  accountId: {
    accountId: number;
    accountName: string;
    fromDate?: string | null;
    toDate?: string | null;
    compact?: boolean;
  }["accountId"],
  fromDate: {
    accountId: number;
    accountName: string;
    fromDate?: string | null;
    toDate?: string | null;
    compact?: boolean;
  }["fromDate"],
  toDate: {
    accountId: number;
    accountName: string;
    fromDate?: string | null;
    toDate?: string | null;
    compact?: boolean;
  }["toDate"]
) {
  const { t } = useModuleTranslation(accountsCatalog);
  const [open, setOpen] = useState(false);
  const form = useFormDialogForm(statementSchema, { draft: defaults, newPhone: "" });
  const [draft, setDraft] = useFormDialogValue(form, "draft");
  const [filter, setFilter] = useState<"all" | "group" | "person">("all");
  const [search, setSearch] = useState("");
  const [newPhone, setNewPhone] = useFormDialogValue(form, "newPhone");
  const { toast } = useToast();
  const endpoint = `/api/properties/accounts/${accountId}/whatsapp-statement`;
  const settingsKey = ["properties-account-wa-statement", accountId];
  const historyKey = ["properties-account-wa-history", accountId];

  const {
    data: settings,
    isLoading: settingsLoading,
    error: settingsError,
  } = useQuery<PropertiesWaSettings>({
    queryKey: settingsKey,
    queryFn: () => jsonRequest(endpoint),
    enabled: open,
    staleTime: 0,
  });
  const { data: chats = [], isLoading: chatsLoading } = useQuery<WhatsAppChat[]>({
    queryKey: ["properties-wa-available-chats"],
    queryFn: () => jsonRequest("/api/whatsapp/chats/pos"),
    enabled: open,
    staleTime: 60_000,
    retry: false,
  });
  const { data: history = [] } = useQuery<Delivery[]>({
    queryKey: historyKey,
    queryFn: () => jsonRequest(endpoint + "/history"),
    enabled: open,
    staleTime: 0,
  });

  useEffect(() => {
    if (open && settings) form.reset({ draft: settings, newPhone: "" });
  }, [open, settings, accountId, form]);

  const displayedChats = useMemo(
    () =>
      chats
        .filter((chat) => {
          const isGroup = chat.id.endsWith("@g.us");
          if ((filter === "group" && !isGroup) || (filter === "person" && isGroup)) return false;
          const q = search.trim().toLowerCase();
          return !q || chat.name.toLowerCase().includes(q) || chat.id.toLowerCase().includes(q);
        })
        .slice(0, 100),
    [chats, filter, search]
  );

  const saveMutation = useRecordChangeMutation({
    mutationFn: async (settingsToSave: PropertiesWaSettings) => jsonRequest(endpoint, "PUT", settingsToSave),
    onSuccess: () => {
      refreshLists([settingsKey]);
      toast({ title: t("accounts.propertiesWhatsapp") });
    },
    onError: saveErrorToast(toast, { title: t("accounts.couldNotSaveWhatsapp") }),
  });
  const sendMutation = useRecordChangeMutation({
    mutationFn: async () => {
      // One-click manual delivery also saves the chosen recipient. The selected
      // automatic schedule is not silently enabled; it uses the checkbox below.
      await jsonRequest(endpoint, "PUT", draft);
      await refreshListsAndWait([settingsKey]);
      return jsonRequest(endpoint + "/send", "POST", {
        requestId: crypto.randomUUID(),
        startDate: fromDate || null,
        endDate: toDate || null,
      });
    },
    onSuccess: () => {
      refreshLists([historyKey]);
      toast({ title: t("accounts.whatsappAccepted"), description: t("accounts.checkSelectedChat") });
    },
    onError: (error: Error) => {
      refreshLists([historyKey]);
      toast({ title: t("accounts.statementNot"), description: error.message, variant: "destructive" });
    },
  });
  return {
    open,
    setOpen,
    form,
    draft,
    setDraft,
    filter,
    setFilter,
    search,
    setSearch,
    newPhone,
    setNewPhone,
    settingsLoading,
    settingsError,
    chats,
    chatsLoading,
    history,
    displayedChats,
    saveMutation,
    sendMutation,
  };
}
