// Extracted from ./LocationWhatsappDeliveryHistoryDialog.tsx
import { type SetStateAction, type RefObject, type Dispatch, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import {
  newIdempotencyToken,
  type DeliveryEntry,
  type DeliveryHistoryResponse,
  type Props,
} from "./LocationWhatsappDeliveryHistoryDialogHelpers";
import { API } from "@/lib/api/endpoints";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";
import { type InventoryLocation } from "@/pages/location-inventory/locationInventoryTypes";
import { saveErrorToast } from "@/lib/saveErrorToast";

export function useLocationWhatsappDeliveryHistoryDialogState({
  location,
  companyId,
  canSendWithCost,
}: Pick<Props, "location" | "companyId" | "canSendWithCost">) {
  const [open, setOpen] = useState(false);
  const [retryingId, setRetryingId] = useState<number | null>(null);
  const retryLockRef = useRef(false);
  const { toast } = useToast();
  const recordChanges = useExistingRecordChangeAccess();

  const historyQuery = useQuery<DeliveryHistoryResponse>({
    queryKey: [API.locations.list.path, location.id, "whatsapp-deliveries", companyId],
    queryFn: async () => loadHistory(location),
    enabled: open && !!companyId,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const retryMutation = useMutation({
    mutationFn: async (delivery: DeliveryEntry) => {
      if (!recordChanges.allowed) throw new Error(recordChanges.reason ?? "");
      setRetryingId(delivery.id);
      const idempotencyKey = newIdempotencyToken();
      const response = await apiRequest(
        "POST",
        `/api/locations/${location.id}/whatsapp-deliveries/${delivery.id}/retry`,
        { idempotencyKey }
      );
      return response.json();
    },
    onSuccess: (result) => {
      toast({
        title: result.duplicate
          ? locationInventoryText("location-inventory.retryAlreadyProcessed")
          : locationInventoryText("location-inventory.stockReportResent"),
        description: locationInventoryText("location-inventory.itemsSentTo", {
          itemCount: result.itemCount ?? 0,
          destinationGroupName:
            result.destinationGroupName || locationInventoryText("location-inventory.theLinkedWhatsappGroup"),
        }),
      });
    },
    onError: saveErrorToast(toast, { title: locationInventoryText("location-inventory.retryFailed") }),
    onSettled: async () => {
      await finishDeliveryRetry(retryLockRef, setRetryingId, location);
    },
  });

  const handleRetry = (delivery: DeliveryEntry) => {
    if (retryLockRef.current || retryMutation.isPending) return;
    if (delivery.includeCost && !canSendWithCost) {
      toast({
        title: locationInventoryText("location-inventory.costReportRestricted"),
        description: locationInventoryText("location-inventory.costPriceAndTotal2"),
        variant: "destructive",
      });
      return;
    }
    retryLockRef.current = true;
    retryMutation.mutate(delivery);
  };

  const summary = historyQuery.data?.summary;
  const deliveries = historyQuery.data?.deliveries ?? [];
  return { setOpen, open, retryingId, recordChanges, historyQuery, retryMutation, handleRetry, summary, deliveries };
}

async function finishDeliveryRetry(
  retryLockRef: RefObject<boolean>,
  setRetryingId: Dispatch<SetStateAction<number | null>>,
  location: InventoryLocation
) {
  retryLockRef.current = false;
  setRetryingId(null);
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: [API.locations.list.path, location.id, "whatsapp-deliveries"] }),
    queryClient.invalidateQueries({ queryKey: [API.locations.list.path, location.id, "whatsapp-schedule"] }),
  ]);
}

async function loadHistory(location: InventoryLocation) {
  const response = await fetch(`/api/locations/${location.id}/whatsapp-deliveries?limit=50`, {
    credentials: "include",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(
      body?.message || locationInventoryText("location-inventory.failedToLoadDelivery", { status: response.status })
    );
  }
  return response.json();
}
