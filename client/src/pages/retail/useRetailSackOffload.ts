import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSackOperatorAccess } from "./useSackOperatorAccess";
import { useSackReviewApproval } from "./useSackReviewGuard";
import { apiRequest } from "@/lib/queryClient";
import { getJson, type Location } from "./retailInventoryTypes";
import { offloadSelection, type Preview, type Choice, type Payload, type Result } from "./retailSackOffloadSelection";
import { API } from "@/lib/api/endpoints";
import { retailText } from "@/i18n/catalog/retail";
import { useSaveAction, shownOnScreen } from "@/hooks/use-save-action";
import { companyApiFamily } from "@/lib/frontendDataArchitecture";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
const path = "/api/retail/sack-offload";
export type OffloadProps = {
  companyId: number;
  sackIds: number[];
  locations: Location[];
  onClose: () => void;
  onComplete?: () => void;
};
/** The chosen destination, and what to move from each sack (by sack id). */
const offloadSchema = z.object({ destination: z.string(), choices: z.custom<Record<number, Choice>>() });

export function useRetailSackOffload({ companyId, sackIds, locations, onClose, onComplete }: OffloadProps) {
  const { intake: active, offload: canOffload } = useSackOperatorAccess(companyId);
  const form = useFormDialogForm(offloadSchema, { destination: "", choices: {} });
  const destination = form.watch("destination");
  const [choices, setChoices] = useFormDialogValue(form, "choices");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [retryPayload, setRetryPayload] = useState<Payload | null>(null);
  const inFlight = useRef(false);
  const ids = [...new Set(sackIds)].sort((a, b) => a - b);
  const preview = useOffloadPreview(companyId, ids, canOffload);
  const save = useOffloadSave(companyId, canOffload, {
    onSuccess: (data) => {
      setResult(data);
      setRetryPayload(null);
      setError("");
    },
    onError: setError,
    onSettled: () => {
      inFlight.current = false;
    },
  });
  const data = canOffload ? preview.data : undefined;
  const selectedDestination = destination || defaultDestination(data);
  const locationName = locationLabel(locations, data);
  const { total, valid, selections } = offloadSelection(data?.sacks ?? [], choices);
  const canEdit = canOffload && !save.isPending;
  const busy = !canEdit || preview.isFetching;
  const reviewIsCurrent = useSackReviewApproval(companyId, canEdit && !preview.isError, data, preview.isFetching);
  // Keep local draft controls editable while the posting preview refreshes.
  const editable = canEdit && !retryPayload && !result;
  function perform(payload: Payload) {
    if (inFlight.current || !canOffload) return;
    inFlight.current = true;
    setError("");
    setRetryPayload(payload);
    save.mutate(payload);
  }
  const close = () => {
    // A confirmed offload can close while the inventory and history queries refresh.
    if (inFlight.current && !result) return;
    if (result) onComplete?.();
    onClose();
  };
  return {
    form,
    companyId,
    locations,
    active,
    canOffload,
    choices,
    setChoices,
    error,
    setError,
    result,
    retryPayload,
    setRetryPayload,
    ids,
    preview,
    save,
    data,
    selectedDestination,
    locationName,
    total,
    valid,
    selections,
    busy,
    reviewIsCurrent,
    editable,
    perform,
    close,
  };
}
export type OffloadView = ReturnType<typeof useRetailSackOffload>;

function useOffloadSave(
  companyId: number,
  canOffload: boolean,
  events: { onSuccess: (data: Result) => void; onError: (message: string) => void; onSettled: () => void }
) {
  return useSaveAction<Result, Payload>({
    mutationFn: async (payload) => {
      if (!canOffload || payload.companyId !== companyId) throw Error(retailText("retail.companyChangedReopenSack2"));
      return (await apiRequest("POST", path, payload)).json();
    },
    onAccepted: (data) => events.onSuccess(data),
    invalidate: [
      ["retail-sack-offload-history", companyId],
      ["retail-sack-offload-preview", companyId],
      ["retail-sack-intakes", companyId],
      ["retail-sack-intake-detail", companyId],
      ["retail-sack-location-inventory", companyId],
      ["retail-sack-location-options", companyId],
      ["retail-products"],
      ["retail-catalog-navigation"],
      ["retail-catalog-facets"],
      ["retail-pos-items"],
      companyApiFamily(API.daybook.root.path, companyId),
      companyApiFamily(API.vouchers.root.path, companyId),
    ],
    waitForRefresh: true,
    onSaved: events.onSettled,
    errorTitle: shownOnScreen,
    onFailed: (e) => {
      events.onError(e.message ?? "");
      events.onSettled();
    },
  });
}
function useOffloadPreview(companyId: number, ids: number[], canOffload: boolean) {
  const idList = ids.join(",");
  return useQuery<Preview>({
    queryKey: ["retail-sack-offload-preview", companyId, idList],
    queryFn: ({ signal }) =>
      getJson(path + "/preview?" + new URLSearchParams({ companyId: String(companyId), sackIds: idList }), signal),
    enabled: canOffload && ids.length > 0 && ids.length <= 50,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

function locationLabel(locations: Location[], data: Preview | undefined) {
  return (id: number) =>
    locations.find((l) => l.id === id)?.name ?? data?.destinations.find((l) => l.id === id)?.name ?? `Location #${id}`;
}

function defaultDestination(data: Preview | undefined) {
  return data?.destinations.length === 1 ? String(data.destinations[0].id) : "";
}
