// Owns the Location WhatsApp stock-report dialog: the location, the group list read,
// the chosen group, the enabled switch and the save/test requests.
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { type ExistingRecordChangeAccess, useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest } from "@/lib/queryClient";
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
import { doneToast } from "@/lib/errorToast";
import { useSaveAction } from "@/hooks/use-save-action";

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

const groupSchema = z.object({
  selectedId: z.string(),
  enabled: z.boolean(),
});

async function sendTestMessage(
  recordChanges: ExistingRecordChangeAccess,
  { id, whatsappGroupChatId }: WhatsappTestVariables
) {
  if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
  const res = await apiRequest("POST", PATHS.whatsappTest(id), { whatsappGroupChatId });
  return res.json();
}

export function useWhatsappGroupDialog(
  canManageWhatsapp: boolean,
  onLocationUpdated: (loc: InventoryLocation) => void
) {
  const recordChanges = useExistingRecordChangeAccess();
  const [open, setOpen] = useState(false);
  const [location, setLocation] = useState<InventoryLocation | null>(null);
  const [search, setSearch] = useState("");
  const form = useFormDialogForm(groupSchema, { selectedId: "", enabled: false });
  const [selectedId, setSelectedId] = useFormDialogValue(form, "selectedId");
  const [enabled, setEnabled] = useFormDialogValue(form, "enabled");
  const chats = useWhatsappGroupChats(open && canManageWhatsapp, search);

  const saveMutation = useSaveAction({
    mutationFn: (link: WhatsappGroupVariables) => saveGroupLink(recordChanges, link),
    invalidate: [[API.locations.list.path]],
    success: (updated: InventoryLocation) => whatsappSavedToast(updated),
    onSaved: (updated) => {
      onLocationUpdated(updated);
      setOpen(false);
    },
    errorTitle: locationInventoryText("location-inventory.updateFailed"),
  });

  const testMutation = useSaveAction({
    mutationFn: (variables: WhatsappTestVariables) => sendTestMessage(recordChanges, variables),
    success: (result) => doneToast(locationInventoryText("location-inventory.whatsappTestSent"), result.message),
    errorTitle: locationInventoryText("location-inventory.whatsappTestFailed"),
  });

  const openFor: OpenLocationDialog = (loc, e) => {
    e?.stopPropagation();
    setLocation(loc);
    setSearch("");
    form.reset({
      selectedId: loc.whatsappGroupChatId ?? "",
      enabled: Boolean(loc.whatsappStockReportsEnabled ?? loc.whatsappGroupChatId),
    });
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
      form,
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
      onSave: async () => {
        if (location)
          await saveMutation.mutateAsync({ id: location.id, whatsappGroupChatId: chatId, enabled: linkedEnabled });
      },
      testPending: testMutation.isPending,
      savePending: saveMutation.isPending,
    },
  };
}

export type WhatsappGroupDialogProps = ReturnType<typeof useWhatsappGroupDialog>["dialogProps"];

async function saveGroupLink(
  recordChanges: ExistingRecordChangeAccess,
  { id, whatsappGroupChatId, enabled }: WhatsappGroupVariables
) {
  if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
  const res = await apiRequest("PUT", PATHS.whatsappSettings(id), {
    whatsappGroupChatId,
    enabled,
  });
  return res.json();
}
