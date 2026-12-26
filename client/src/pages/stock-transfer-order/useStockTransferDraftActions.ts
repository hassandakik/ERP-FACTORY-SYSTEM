// Restore and discard of the local Stock Transfer Order draft.
import { stockTransferChargeText } from "@/i18n/catalog/stock-transfer-charges";
import type { OrderItem } from "../stocktransferorder/types";
import { DRAFT_KEY } from "../stocktransferorder/utils";
import type { StockTransferCharge } from "./stockTransferCharges";
import type { useStockTransferOrderQueries } from "./useStockTransferOrderQueries";
import { stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";

type DraftActionsInput = Pick<
  Awaited<ReturnType<typeof useStockTransferOrderQueries>>,
  | "draftKey"
  | "editVoucherId"
  | "setCharges"
  | "setDestinationLocationId"
  | "setSelectedLocationIds"
  | "setOrderItems"
  | "setTransferDate"
  | "setIsOptional"
  | "setHasDraft"
  | "toast"
>;

interface StoredDraft {
  destinationLocationId?: number | null;
  orderItems?: OrderItem[];
  charges?: StockTransferCharge[];
  selectedLocationIds?: number[];
  transferDate?: string;
  isOptional?: boolean;
}

/** This company's draft, or for a new order the pre-company legacy draft (which is then migrated). */
function readStoredDraft(draftKey: string | null, editVoucherId: number | null) {
  const scoped = draftKey ? localStorage.getItem(draftKey) : null;
  const legacy = !scoped && editVoucherId === null;
  const saved = scoped ?? (legacy ? localStorage.getItem(DRAFT_KEY) : null);
  return { saved, legacy };
}

function applyStoredDraft(draft: StoredDraft, input: DraftActionsInput) {
  input.setDestinationLocationId(draft.destinationLocationId ?? null);
  input.setCharges(draft.charges ?? []);
  if (draft.selectedLocationIds) input.setSelectedLocationIds(draft.selectedLocationIds);
  if (draft.orderItems) input.setOrderItems(draft.orderItems);
  if (draft.transferDate) input.setTransferDate(new Date(draft.transferDate));
  if (draft.isOptional !== undefined) input.setIsOptional(draft.isOptional);
}

export function useStockTransferDraftActions(input: DraftActionsInput) {
  const { draftKey, editVoucherId, setHasDraft, toast } = input;

  const restoreDraft = async () => {
    try {
      const { saved, legacy } = readStoredDraft(draftKey, editVoucherId);
      if (!saved) return;
      applyStoredDraft(JSON.parse(saved) as StoredDraft, input);
      if (legacy && draftKey) {
        localStorage.setItem(draftKey, saved);
        localStorage.removeItem(DRAFT_KEY);
      }
      setHasDraft(false);
      toast({ title: stockTransferOrderText("stock-transfer-order.draftRestored") });
    } catch {
      toast({ title: stockTransferOrderText("stock-transfer-order.couldNotRestoreDraft"), variant: "destructive" });
    }
  };

  const discardDraft = async () => {
    try {
      if (draftKey) {
        const hadScoped = localStorage.getItem(draftKey) !== null;
        localStorage.removeItem(draftKey);
        if (!hadScoped && editVoucherId === null) localStorage.removeItem(DRAFT_KEY);
      }
      setHasDraft(false);
    } catch {
      toast({ title: stockTransferChargeText("discardFailed"), variant: "destructive" });
    }
  };

  return { restoreDraft, discardDraft };
}
