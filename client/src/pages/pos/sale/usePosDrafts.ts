// POS drafts: the shop's saved drafts, today's draft auto-attach, the 3-second
// autosave, manual "Update draft", and loading a draft back into the grid.
import { useEffect, useRef, useState } from "react";
import { API } from "@/lib/api/endpoints";
import { useQuery } from "@tanstack/react-query";
import { getErrorDetails } from "@shared/errorUtils";
import { fetchPosDraft } from "@/lib/api/posSaleReads";
import { posText } from "@/i18n/catalog/pos";
import type { InventoryItem, PosAutoSaveState, PosDraftItem, PosDraftSummary } from "../pos-components/posTypes";
import { usePosAutosave } from "../hooks/usePosAutosave";
import { usePosDraftMutations } from "../hooks/usePosDraftMutations";
import type { PosCart, PosDraftsHeader, PosSettlementController } from "./posSaleContracts";
import type { PosSaleSession } from "./usePosSaleSession";
import type { PosDraftsDialogProps } from "../pos-components/POSDialogs";

export function usePosDrafts(input: {
  session: PosSaleSession;
  cart: PosCart;
  settlement: PosSettlementController;
  inventory: InventoryItem[];
}) {
  const { session, cart, settlement, inventory } = input;
  const { toast, writesDisabled, editVoucherId } = session;
  const activeLocation = session.locations.active;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [currentDraftId, setCurrentDraftId] = useState<number | null>(null);
  const [lastAutosaved, setLastAutosaved] = useState<Date | null>(null);
  const lastSavedFingerprintRef = useRef<string>("");
  const autoSaveInProgressRef = useRef(false);
  const autoSaveStateRef = useRef<PosAutoSaveState>({
    activeLocation: null,
    rows: [],
    notes: "",
    isCreditSale: false,
    paymentAccountType: "",
    paymentAccountId: null,
    selectedCustomerId: null,
    currentDraftId: null,
    saveDraftIsPending: false,
  });

  const { data: drafts = [], refetch: refetchDrafts } = useQuery<PosDraftSummary[]>({
    queryKey: activeLocation ? [`${API.pos.drafts.path}?locationId=${activeLocation.id}`] : [],
    enabled: !!activeLocation,
  });

  const content = {
    rows: cart.rows,
    notes: cart.notes,
    isCreditSale: settlement.isCreditSale,
    paymentAccountType: settlement.paymentAccountType,
    paymentAccountId: settlement.paymentAccountId,
    selectedCustomerId: settlement.selectedCustomerId,
  };
  const { saveDraftMutation, deleteDraftMutation } = usePosDraftMutations({
    ...content,
    activeLocation,
    writesDisabled,
    currentDraftId,
    setCurrentDraftId,
    setLastAutosaved,
    lastSavedFingerprintRef,
    toast,
  });

  // Keep autoSaveStateRef in sync
  Object.assign(autoSaveStateRef.current, content, {
    activeLocation,
    currentDraftId,
    saveDraftIsPending: saveDraftMutation.isPending,
  });

  useAttachTodaysDraft(drafts, currentDraftId, setCurrentDraftId);

  usePosAutosave({
    autoSaveStateRef,
    autoSaveInProgressRef,
    lastSavedFingerprintRef,
    setCurrentDraftId,
    setLastAutosaved,
    refetchDrafts: () => void refetchDrafts(),
    // An existing receipt must never be silently saved as a new POS draft.
    disabled: writesDisabled || !!editVoucherId,
  });

  const loadDraft = async (draftId: number) => {
    try {
      const draft = await fetchPosDraft<PosDraftSummary>(draftId);
      applyDraft(draft, settlement, cart, inventory);
      setCurrentDraftId(draftId);
      setDialogOpen(false);
      toast({
        title: posText("pos.usePosCheckout.draftLoaded"),
        description: posText("pos.usePosCheckout.transactionHasBeenLoadedFromDraft"),
      });
    } catch (error) {
      toast({
        title: posText("pos.usePosCheckout.loadFailed"),
        description: getErrorDetails(error).message || "Failed to load draft",
        variant: "destructive",
      });
    }
  };

  /** A new sale starts unattached to any draft. */
  const resetForNewSale = () => {
    setCurrentDraftId(null);
    lastSavedFingerprintRef.current = "";
    setLastAutosaved(null);
  };

  const header: PosDraftsHeader = {
    drafts,
    lastAutosaved,
    onOpenDialog: () => setDialogOpen(true),
    onUpdateDraft: writesDisabled ? undefined : () => saveDraftMutation.mutate(undefined),
  };
  const dialogProps: PosDraftsDialogProps = {
    open: dialogOpen,
    onOpenChange: setDialogOpen,
    drafts,
    onLoad: (id) => void loadDraft(id),
    deleteDraft: deleteDraftMutation,
    allowDraftMutations: !writesDisabled,
  };
  return { header, dialogProps, resetForNewSale };
}

/** Auto-attach to today's draft. */
function useAttachTodaysDraft(
  drafts: PosDraftSummary[],
  currentDraftId: number | null,
  setCurrentDraftId: (id: number) => void
) {
  useEffect(() => {
    if (currentDraftId !== null) return;
    if (!Array.isArray(drafts) || drafts.length === 0) return;
    const todayUTC = new Date().toISOString().slice(0, 10);
    const todayDraft = drafts.find((d) => {
      const rawDate = d.updatedAt || d.createdAt;
      if (!rawDate) return false;
      const dateObj = new Date(rawDate);
      if (isNaN(dateObj.getTime())) return false;
      return dateObj.toISOString().slice(0, 10) === todayUTC;
    });
    if (todayDraft) setCurrentDraftId(todayDraft.id);
  }, [currentDraftId, drafts, setCurrentDraftId]);
}

/** Puts a loaded draft's settlement, note and lines on the screen. */
function applyDraft(
  draft: PosDraftSummary,
  settlement: PosSettlementController,
  cart: PosCart,
  inventory: InventoryItem[]
) {
  if (draft.paymentAccountType) settlement.setPaymentAccountType(draft.paymentAccountType);
  if (draft.paymentAccountId) settlement.setPaymentAccountId(String(draft.paymentAccountId));
  settlement.setIsCreditSale(draft.isCreditSale || false);
  if (draft.isCreditSale && draft.paymentAccountId) {
    settlement.setSelectedCustomerId(String(draft.paymentAccountId));
  }
  cart.setNotes(draft.notes || "");
  cart.setRows(draftRows(draft, inventory));
}

/** A draft's lines as grid rows, plus the empty line the grid always ends with. */
function draftRows(draft: PosDraftSummary, inventory: InventoryItem[]) {
  const rows = (Array.isArray(draft.items) ? draft.items : []).map((item: PosDraftItem, index: number) => {
    const rate = parseFloat(String(item.rate ?? 0));
    const inventoryItem = inventory.find((i) => i.stockItemId === item.stockItemId);
    return {
      id: String(index + 1),
      itemName: item.stockItemName ?? "",
      stockItemCode: item.stockItemCode || "",
      stockItemId: item.stockItemId,
      quantity: parseFloat(String(item.quantity ?? 0)),
      rate,
      rateUSD: rate,
      amount: parseFloat(String(item.amount ?? 0)),
      configuredPrice: inventoryItem?.configuredPrice,
    };
  });
  rows.push({
    id: String(rows.length + 1),
    itemName: "",
    stockItemCode: "",
    stockItemId: undefined,
    quantity: 0,
    rate: 0,
    rateUSD: 0,
    amount: 0,
    configuredPrice: undefined,
  });
  return rows;
}
