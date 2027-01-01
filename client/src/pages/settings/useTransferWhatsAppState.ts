// Extracted from ./TransferWhatsAppSection.tsx
import { useSaveAction } from "@/hooks/use-save-action";
import { getErrorDetails } from "@shared/errorUtils";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog } from "@/i18n/catalog/settings-whatsapp";
import { refreshLists } from "@/lib/refreshGroups";

interface CompanyWaSetting {
  companyId: number;
  companyName: string;
  groupChatId: string;
}

interface TransferWaSettings {
  companies: CompanyWaSetting[];
  hasCredentials: boolean;
  waEnabled: boolean;
}

interface GreenChat {
  id: string;
  name: string;
  type: string;
}

export interface LocationItem {
  id: number;
  name: string;
  transferWaGroupChatId?: string | null;
}

async function saveLocationTransferGroup({
  id,
  name,
  transferWaGroupChatId,
}: {
  id: number;
  name: string;
  transferWaGroupChatId: string | null;
}) {
  const res = await apiRequest("PATCH", `/api/locations/${id}`, { name, transferWaGroupChatId });
  return res.json();
}

export function useTransferWhatsAppState() {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  const { toast } = useToast();
  const [expanded, setExpanded] = useState(false);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [chats, setChats] = useState<GreenChat[]>([]);
  const [savingCompany, setSavingCompany] = useState<number | null>(null);

  // Per-location dialog state
  const [locDialogOpen, setLocDialogOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState<LocationItem | null>(null);
  const [selectedChatId, setSelectedChatId] = useState("");
  const [chatSearch, setChatSearch] = useState("");

  const { data: settings, isLoading } = useQuery<TransferWaSettings>({
    queryKey: ["/api/git/transfer-wa-settings"],
    enabled: expanded,
  });

  const { data: locations = [], isLoading: locLoading } = useQuery<LocationItem[]>({
    queryKey: [API.locations.list.path],
    enabled: expanded,
  });

  async function loadChats({ refresh = false } = {}) {
    if (chats.length > 0 && !refresh) return;
    setChatsLoading(true);
    try {
      const res = await apiRequest("GET", "/api/whatsapp/chats");
      const data = (await res.json()) as GreenChat[];
      setChats(data.filter((c) => c.type === "group" || String(c.id).endsWith("@g.us")));
    } catch (e) {
      toast({
        title: t("settings-whatsapp.couldNotLoadChats"),
        description: getErrorDetails(e).message,
        variant: "destructive",
      });
    } finally {
      setChatsLoading(false);
    }
  }

  async function saveCompany(companyId: number, groupChatId: string) {
    setSavingCompany(companyId);
    try {
      await apiRequest("PATCH", `/api/git/transfer-wa-settings/${companyId}`, { groupChatId });
      refreshLists([["/api/git/transfer-wa-settings"]]);
      toast({ title: t("settings-whatsapp.saved"), description: t("settings-whatsapp.transferWaGroupUpdated") });
    } catch (e) {
      toast({
        title: t("settings-whatsapp.saveFailed"),
        description: getErrorDetails(e).message,
        variant: "destructive",
      });
    } finally {
      setSavingCompany(null);
    }
  }

  const saveLocGroupMutation = useSaveAction({
    mutationFn: saveLocationTransferGroup,
    invalidate: [[API.locations.list.path]],
    success: { title: t("settings-whatsapp.saved"), description: t("settings-whatsapp.transferGroupUpdatedFor") },
    onSaved: () => {
      setLocDialogOpen(false);
    },
    errorTitle: t("settings-whatsapp.saveFailed"),
  });

  function openLocDialog(loc: LocationItem) {
    setEditingLoc(loc);
    setSelectedChatId(loc.transferWaGroupChatId ?? "");
    setChatSearch("");
    void loadChats();
    setLocDialogOpen(true);
  }

  function handleSaveLocGroup() {
    if (!editingLoc) return;
    saveLocGroupMutation.mutate({
      id: editingLoc.id,
      name: editingLoc.name,
      transferWaGroupChatId: selectedChatId || null,
    });
  }
  return {
    expanded,
    setExpanded,
    chatsLoading,
    chats,
    setChats,
    savingCompany,
    locDialogOpen,
    setLocDialogOpen,
    editingLoc,
    selectedChatId,
    setSelectedChatId,
    chatSearch,
    setChatSearch,
    settings,
    isLoading,
    locations,
    locLoading,
    loadChats,
    saveCompany,
    saveLocGroupMutation,
    openLocDialog,
    handleSaveLocGroup,
  };
}
