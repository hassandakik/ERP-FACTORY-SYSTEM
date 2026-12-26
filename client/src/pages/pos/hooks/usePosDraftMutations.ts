// Save and delete POS drafts (the autosave timer lives in usePosAutosave).
import type { ClientErrorLike } from "@/lib/clientError";
import { API } from "@/lib/api/endpoints";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { removePosDraftSummary, upsertPosDraftSummary } from "@/api/posApi";
import type { Location, PosToast, SaleRow } from "../pos-components/posTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";
import { draftSaveFields, draftSaveItems, draftItemFingerprint, type DraftMoneyView } from "../sale/posDraftDisplay";

export interface PosDraftContent {
  draftCurrency?: DraftMoneyView;
  rows: SaleRow[];
  notes: string;
  isCreditSale: boolean;
  paymentAccountType: string;
  paymentAccountId: string | null;
  selectedCustomerId: string;
}

export interface UsePosDraftMutationsParams extends PosDraftContent {
  activeLocation: Location | null;
  writesDisabled?: boolean;
  currentDraftId: number | null;
  setCurrentDraftId: (id: number | null) => void;
  setLastAutosaved: (date: Date | null) => void;
  lastSavedFingerprintRef: React.MutableRefObject<string>;
  toast: PosToast;
}

export function usePosDraftMutations({
  activeLocation,
  writesDisabled = false,
  draftCurrency,
  rows,
  notes,
  isCreditSale,
  paymentAccountType,
  paymentAccountId,
  selectedCustomerId,
  currentDraftId,
  setCurrentDraftId,
  setLastAutosaved,
  lastSavedFingerprintRef,
  toast,
}: UsePosDraftMutationsParams) {
  const { t } = useModuleTranslation(posCatalog);

  const deleteDraftMutation = useMutation({
    mutationFn: async (id: number) => {
      if (writesDisabled) throw new Error(posText("pos.thisPosAccountIs"));
      return apiRequest("DELETE", `${API.pos.drafts.path}/${id}`);
    },
    onSuccess: (_data, draftId) => {
      removePosDraftSummary(activeLocation?.id, draftId);
      toast({
        title: t("pos.usePosMutations.draftDeleted"),
        description: t("pos.usePosMutations.draftHasBeenDeletedSuccessfully"),
      });
    },
  });

  const saveDraftMutation = useMutation({
    mutationFn: async () => {
      if (writesDisabled) throw new Error(posText("pos.thisPosAccountIs"));
      if (!activeLocation) throw new Error(posText("pos.noLocationSelected"));
      const validItems = rows.filter((r) => r.stockItemId && r.quantity > 0 && r.rate > 0);
      if (validItems.length === 0) throw new Error(posText("pos.noItemsToSave"));
      const fields = draftSaveFields(draftCurrency);
      const items = draftSaveItems(validItems, draftCurrency);
      const fingerprint = JSON.stringify({
        ...fields,
        items: draftItemFingerprint(validItems, draftCurrency),
        notes,
        isCreditSale,
        paymentAccountType,
        paymentAccountId,
        selectedCustomerId,
      });
      const draftData = {
        ...fields,
        locationId: activeLocation.id,
        paymentAccountType: isCreditSale ? "credit" : paymentAccountType,
        paymentAccountId: isCreditSale
          ? selectedCustomerId
            ? parseInt(selectedCustomerId)
            : null
          : paymentAccountId
            ? parseInt(paymentAccountId)
            : null,
        isCreditSale,
        notes,
        items,
      };
      const res = currentDraftId
        ? await apiRequest("PATCH", `${API.pos.drafts.path}/${currentDraftId}`, draftData)
        : await apiRequest("POST", API.pos.drafts.path, draftData);
      const data = await res.json();
      return { data, locationId: activeLocation.id, items: draftCurrency ? items : validItems, fingerprint };
    },
    onSuccess: ({ data, locationId, items, fingerprint }) => {
      setCurrentDraftId(data.id);
      setLastAutosaved(new Date());
      upsertPosDraftSummary(locationId, data, items);
      lastSavedFingerprintRef.current = fingerprint;
      toast({
        title: t("pos.usePosMutations.draftSaved"),
        description: t("pos.usePosMutations.yourTransactionHasBeenSavedAs"),
      });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({
        title: t("pos.usePosMutations.saveFailed"),
        description: error.message || posText("pos.failedToSaveDraft"),
        variant: "destructive",
      });
    },
  });

  return { deleteDraftMutation, saveDraftMutation };
}
