// Owns the Location WhatsApp stock-report dialog: the location, the group list read,
// the chosen group, the enabled switch and the save/test requests.
import { type SetStateAction, type Dispatch, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { type ExistingRecordChangeAccess, useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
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
import { locationInventoryText, locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { saveErrorToast } from "@/lib/saveErrorToast";

export interface WhatsappGroupChats {
  rows: WhatsappGroup[];
  loading: boolean;
  refreshing: boolean;
  connectionError: string | null;
  retry: () => void;
}

/** The connected account's groups, filtered by the dialog's search; read only while the dialog is open. */
function useWhatsappGroupChats(enabled: boolean, search: string): WhatsappGroupChats & { all: WhatsappGroup[] } {
  const { t } = useModuleTranslation(locationInventoryCatalog);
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
    error instanceof Error ? error.message : error ? t("location-inventory.couldNotLoadWhatsapp") : null;
  return { all, rows, loading: isLoading, refreshing: isFetching, connectionError, retry: () => void refetch() };
}

function whatsappSavedToast(
  updated: Pick<InventoryLocation, "whatsappGroupChatId" | "whatsappStockReportsEnabled" | "whatsappGroupName">
) {
  const linked = Boolean(updated.whatsappGroupChatId);
  const reportEnabled = linked && updated.whatsappStockReportsEnabled === true;
  return {
    title: linked
      ? locationInventoryText("location-inventory.whatsappSettingsSaved")
      : locationInventoryText("location-inventory.whatsappGroupRemoved"),
    description: linked
      ? locationInventoryText(
          reportEnabled ? "location-inventory.groupReportsEnabled" : "location-inventory.groupReportsDisabled",
          {
            whatsappGroupName: updated.whatsappGroupName || locationInventoryText("location-inventory.whatsappGroup"),
          }
        )
      : locationInventoryText("location-inventory.thisLocationNoLonger"),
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
    mutationFn: async ({ id, whatsappGroupChatId, enabled: reportsEnabled }: WhatsappGroupVariables) =>
      saveGroupLink(recordChanges, id, whatsappGroupChatId, reportsEnabled),
    onSuccess: (updated) => {
      toast(whatsappSavedToast(updated));
      void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      onLocationUpdated(updated);
      setOpen(false);
    },
    onError: saveErrorToast(toast, { title: locationInventoryText("location-inventory.updateFailed") }),
  });

  const testMutation = useMutation({
    mutationFn: async ({ id, whatsappGroupChatId }: WhatsappTestVariables) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      const res = await apiRequest("POST", PATHS.whatsappTest(id), { whatsappGroupChatId });
      return res.json();
    },
    onSuccess: (result) =>
      toast({ title: locationInventoryText("location-inventory.whatsappTestSent"), description: result.message }),
    onError: saveErrorToast(toast, { title: locationInventoryText("location-inventory.whatsappTestFailed") }),
  });

  const openFor: OpenLocationDialog = (loc, e) => {
    fillGroupForm({ e, setLocation, loc, setSelectedId, setSearch, setOpen });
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

function fillGroupForm({
  e,
  setLocation,
  loc,
  setSelectedId,
  setSearch,
  setOpen,
}: {
  e: { stopPropagation: () => void } | undefined;
  setLocation: Dispatch<SetStateAction<InventoryLocation | null>>;
  loc: InventoryLocation;
  setSelectedId: Dispatch<SetStateAction<string>>;
  setSearch: Dispatch<SetStateAction<string>>;
  setOpen: Dispatch<SetStateAction<boolean>>;
}) {
  e?.stopPropagation();
  setLocation(loc);
  setSelectedId(loc.whatsappGroupChatId ?? "");
  setSearch("");
  setOpen(true);
}

async function saveGroupLink(
  recordChanges: ExistingRecordChangeAccess,
  id: number,
  whatsappGroupChatId: string | null,
  reportsEnabled: boolean
) {
  if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
  const res = await apiRequest("PUT", PATHS.whatsappSettings(id), {
    whatsappGroupChatId,
    enabled: reportsEnabled,
  });
  return res.json();
}
