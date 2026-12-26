// Delete-location and archive-stock-group confirmations: each owns its open and busy flags and its request.
import { useState } from "react";
import { getErrorDetails } from "@shared/errorUtils";
import { useToast } from "@/hooks/use-toast";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { API } from "@/lib/api/endpoints";
import { LOCATION_INVENTORY_PATHS as PATHS } from "@/lib/api/locationInventoryReads";
import type { LocationSelection } from "./locationInventoryFeatureTypes";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onConfirm: () => void;
}

interface ConfirmDialog<TExtra> {
  open: () => void;
  dialogProps: ConfirmDialogProps & TExtra;
}

export function useDeleteLocationDialog(
  selection: Pick<LocationSelection, "location" | "clearLocation">
): ConfirmDialog<{ locationName: string | undefined }> {
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { location } = selection;

  const confirm = async () => {
    if (!location || !recordChanges.allowed) return;
    setBusy(true);
    try {
      await apiRequest("DELETE", PATHS.location(location.id));
      void queryClient.invalidateQueries({ queryKey: [API.locations.list.path] });
      toast({
        title: locationInventoryText("location-inventory.locationDeleted"),
        description: locationInventoryText("location-inventory.deleted", { name: location.name }),
      });
      selection.clearLocation();
      setOpen(false);
    } catch (error) {
      toast({
        title: locationInventoryText("location-inventory.deleteFailed"),
        description: getErrorDetails(error).message,
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  return {
    open: () => setOpen(true),
    dialogProps: { open, onOpenChange: setOpen, busy, onConfirm: () => void confirm(), locationName: location?.name },
  };
}

export function useArchiveGroupDialog(
  selection: Pick<LocationSelection, "location" | "group" | "setGroup">
): ConfirmDialog<{ locationName: string | undefined; groupName: string | undefined }> {
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { location, group } = selection;

  const confirm = async () => {
    if (!location || !group || !recordChanges.allowed) return;
    setBusy(true);
    try {
      await apiRequest("POST", PATHS.stockGroupArchives, {
        locationId: location.id,
        stockGroupId: group.groupId,
      });
      void queryClient.invalidateQueries({ queryKey: [PATHS.locationInventory(location.id)] });
      toast({ title: locationInventoryText("location-inventory.stockGroupArchived") });
      selection.setGroup(null);
      setOpen(false);
    } catch (error) {
      toast({
        title: locationInventoryText("location-inventory.archiveFailed"),
        description: getErrorDetails(error).message,
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  return {
    open: () => setOpen(true),
    dialogProps: {
      open,
      onOpenChange: setOpen,
      busy,
      onConfirm: () => void confirm(),
      locationName: location?.name,
      groupName: group?.groupName,
    },
  };
}
