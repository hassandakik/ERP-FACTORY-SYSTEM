// Owns the Location WhatsApp stock-report dialog: the location, the group list read,
// the chosen group, the enabled switch and the save/test requests.
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { fetchLocationWhatsappGroups, LOCATION_INVENTORY_PATHS as PATHS } from "@/lib/api/locationInventoryReads";
import type {
  InventoryLocation,
  WhatsappGroup,
  WhatsappGroupVariables,
  WhatsappTestVariables,
} from "./locationInventoryTypes";
import type { OpenLocationDialog } from "./locationInventoryFeatureTypes";

export interface WhatsappGroupChats {
  rows: WhatsappGroup[];
  loading: boolean;
  refreshing: boolean;
  connectionError: string | null;
  retry: () => void;
}

/** The connected account's groups, filtered by the dialog's search; read only while the dialog is open. */
function useWhatsappGroupChats(enabled: boolean, search: string): WhatsappGroupChats & { all: WhatsappGroup[] } {
  const {
    data: all = [],
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery<WhatsappGroup[]>({
    queryKey: [PATHS.whatsappGroups],
    queryFn: () => fetchLocationWhatsappGroups<WhatsappGroup>(),
    enabled,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return all;
    return all.filter((chat) =>
      String(chat.name ?? "")
        .toLowerCase()
        .includes(term)
    );
  }, [all, search]);
  // Surface the actual disconnected/credentials/API failure and offer an explicit retry.
  const connectionError =
    error instanceof Error
      ? error.message
      : error
        ? "Could not load WhatsApp groups from the connected account."
        : null;
  return { all, rows, loading: isLoading, refreshing: isFetching, connectionError, retry: () => void refetch() };
}

function whatsappSavedToast(
  updated: Pick<InventoryLocation, "whatsappGroupChatId" | "whatsappStockReportsEnabled" | "whatsappGroupName">
) {
  const linked = Boolean(updated.whatsappGroupChatId);
  const reportEnabled = linked && updated.whatsappStockReportsEnabled === true;
  return {
    title: linked ? "WhatsApp settings saved" : "WhatsApp group removed",
    description: linked
      ? `${updated.whatsappGroupName || "WhatsApp group"} is ${reportEnabled ? "enabled" : "linked but disabled"} for location stock reports.`
      : "This location no longer has a WhatsApp stock-report group.",
  };
}

export function useWhatsappGroupDialog(
  canManageWhatsapp: boolean,
  onLocationUpdated: (loc: InventoryLocation) => void
) {
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [open, setOpen] = useState(false);
  const [location, setLocation] = useState<InventoryLocation | null>(null);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [enabled, setEnabled] = useState(false);
  const chats = useWhatsappGroupChats(open && canManageWhatsapp, search);

  useEffect(() => {
    if (!open) return;
    setEnabled(Boolean(location?.whatsappStockReportsEnabled ?? location?.whatsappGroupChatId));
  }, [open, location]);

  const saveMutation = useMutation({
    mutationFn: async ({ id, whatsappGroupChatId, enabled: reportsEnabled }: WhatsappGroupVariables) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("PUT", PATHS.whatsappSettings(id), {
        whatsappGroupChatId,
        enabled: reportsEnabled,
      });
      return res.json();
    },
    onSuccess: (updated) => {
      toast(whatsappSavedToast(updated));
      void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      onLocationUpdated(updated);
      setOpen(false);
    },
    onError: (error: Error) => toast({ title: "Update failed", description: error.message, variant: "destructive" }),
  });

  const testMutation = useMutation({
    mutationFn: async ({ id, whatsappGroupChatId }: WhatsappTestVariables) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("POST", PATHS.whatsappTest(id), { whatsappGroupChatId });
      return res.json();
    },
    onSuccess: (result) => toast({ title: "WhatsApp test sent", description: result.message }),
    onError: (error: Error) =>
      toast({ title: "WhatsApp test failed", description: error.message, variant: "destructive" }),
  });

  const openFor: OpenLocationDialog = (loc, e) => {
    e?.stopPropagation();
    setLocation(loc);
    setSelectedId(loc.whatsappGroupChatId ?? "");
    setSearch("");
    setOpen(true);
  };

  const selectedName =
    chats.all.find((chat) => chat.id === selectedId)?.name ||
    (selectedId === location?.whatsappGroupChatId ? location?.whatsappGroupName : null) ||
    null;
  const linkedEnabled = Boolean(selectedId) && enabled;
  const chatId = selectedId || null;

  return {
    open: openFor,
    dialogProps: {
      open,
      onOpenChange: setOpen,
      locationName: location?.name,
      chats,
      search,
      setSearch,
      selectedId,
      setSelectedId,
      selectedName,
      enabled,
      setEnabled,
      onTest: () => {
        if (location) testMutation.mutate({ id: location.id, whatsappGroupChatId: chatId });
      },
      onSave: () => {
        if (location) saveMutation.mutate({ id: location.id, whatsappGroupChatId: chatId, enabled: linkedEnabled });
      },
      testPending: testMutation.isPending,
      savePending: saveMutation.isPending,
    },
  };
}

export type WhatsappGroupDialogProps = ReturnType<typeof useWhatsappGroupDialog>["dialogProps"];
