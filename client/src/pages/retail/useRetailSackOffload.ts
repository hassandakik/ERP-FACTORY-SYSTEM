import { useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useSackOperatorAccess } from "./useSackOperatorAccess";
import { useSackReviewApproval } from "./useSackReviewGuard";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { invalidateCompanyApiFamily } from "@/lib/frontendDataArchitecture";
import { getJson, type Location } from "./retailInventoryTypes";
import { offloadSelection, type Preview, type Choice, type Payload, type Result } from "./retailSackOffloadSelection";
import { API } from "@/lib/api/endpoints";
import { retailText } from "@/i18n/catalog/retail";
const path = "/api/retail/sack-offload";
export type OffloadProps = {
  companyId: number;
  sackIds: number[];
  locations: Location[];
  onClose: () => void;
  onComplete?: () => void;
};
export function useRetailSackOffload({ companyId, sackIds, locations, onClose, onComplete }: OffloadProps) {
  const { intake: active, offload: canOffload } = useSackOperatorAccess(companyId);
  const [destination, setDestination] = useState("");
  const [choices, setChoices] = useState<Record<number, Choice>>({});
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
    setDestination,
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
  return useMutation<Result, Error, Payload>({
    mutationFn: async (payload) => {
      if (!canOffload || payload.companyId !== companyId) throw Error(retailText("retail.companyChangedReopenSack2"));
      return (await apiRequest("POST", path, payload)).json();
    },
    onSuccess: async (data) => {
      events.onSuccess(data);
      await refreshOffload(companyId);
    },
    onError: (e) => events.onError(e.message),
    onSettled: events.onSettled,
  });
}
async function refreshOffload(companyId: number) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["retail-sack-offload-history", companyId] }),
    queryClient.invalidateQueries({ queryKey: ["retail-sack-offload-preview", companyId] }),
    queryClient.invalidateQueries({ queryKey: ["retail-sack-intakes", companyId] }),
    queryClient.invalidateQueries({ queryKey: ["retail-sack-intake-detail", companyId] }),
    queryClient.invalidateQueries({ queryKey: ["retail-sack-location-inventory", companyId] }),
    queryClient.invalidateQueries({ queryKey: ["retail-sack-location-options", companyId] }),
    queryClient.invalidateQueries({ queryKey: ["retail-products"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-catalog-navigation"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-catalog-facets"] }),
    queryClient.invalidateQueries({ queryKey: ["retail-pos-items"] }),
    invalidateCompanyApiFamily(queryClient, API.daybook.root.path, companyId),
    invalidateCompanyApiFamily(queryClient, API.vouchers.root.path, companyId),
  ]);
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
