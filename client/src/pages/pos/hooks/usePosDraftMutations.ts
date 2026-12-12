// Save and delete POS drafts (the autosave timer lives in usePosAutosave).
import type { ClientErrorLike } from "@/lib/clientError";
import { API } from "@/lib/api/endpoints";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { removePosDraftSummary, upsertPosDraftSummary } from "@/api/posApi";
import type { Location, PosToast, SaleRow } from "../pos-components/posTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export interface PosDraftContent {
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
      if (writesDisabled) throw new Error("This POS account is view-only.");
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
      if (writesDisabled) throw new Error("This POS account is view-only.");
      if (!activeLocation) throw new Error("No location selected");
      const validItems = rows.filter((r) => r.stockItemId && r.quantity > 0 && r.rate > 0);
      if (validItems.length === 0) throw new Error("No items to save");
      const draftData = {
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
        items: validItems.map((row) => ({
          stockItemId: row.stockItemId,
          quantity: row.quantity.toString(),
          rate: row.rate.toString(),
          amount: row.amount.toString(),
        })),
      };
      if (currentDraftId) {
        const res = await apiRequest("PATCH", `${API.pos.drafts.path}/${currentDraftId}`, draftData);
        return res.json();
      }
      const res = await apiRequest("POST", API.pos.drafts.path, draftData);
      return res.json();
    },
    onSuccess: (data) => {
      setCurrentDraftId(data.id);
      setLastAutosaved(new Date());
      const validItems = rows.filter((r) => r.stockItemId && r.quantity > 0 && r.rate > 0);
      upsertPosDraftSummary(activeLocation?.id, data, validItems);
      lastSavedFingerprintRef.current = JSON.stringify({
        items: validItems.map((r) => ({ id: r.stockItemId, qty: r.quantity, rate: r.rate })),
        notes,
        isCreditSale,
        paymentAccountType,
        paymentAccountId,
        selectedCustomerId,
      });
      toast({
        title: t("pos.usePosMutations.draftSaved"),
        description: t("pos.usePosMutations.yourTransactionHasBeenSavedAs"),
      });
    },
    onError: (error: ClientErrorLike) => {
      if (error?._handledGlobally) return;
      toast({
        title: t("pos.usePosMutations.saveFailed"),
        description: error.message || "Failed to save draft",
        variant: "destructive",
      });
    },
  });

  return { deleteDraftMutation, saveDraftMutation };
}
