// POS drafts: the shop's saved drafts, today's draft auto-attach, the 3-second
// autosave, manual "Update draft", and loading a draft back into the grid.
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { useEffect, useRef, useState } from "react";
import { API } from "@/lib/api/endpoints";
import { useQuery } from "@tanstack/react-query";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { isSupportedAccountingCurrency, normalizeAccountingCurrencyAlias } from "@shared/currencyCatalog";
import type { InventoryItem, PosAutoSaveState, PosDraftSummary } from "../pos-components/posTypes";
import { createPosDraftLoader } from "./posDraftLoader";
import { hasUnsavedSale } from "../hooks/posDraftFingerprint";
import { usePosAutosave } from "../hooks/usePosAutosave";
import { usePosDraftMutations } from "../hooks/usePosDraftMutations";
import type { PosCart, PosDraftsHeader, PosSettlementController, PosSaleCurrency } from "./posSaleContracts";
import type { PosSaleSession } from "./usePosSaleSession";
import type { PosDraftsDialogProps } from "../pos-components/POSDialogs";

function useLocationDrafts(activeLocation: PosSaleSession["locations"]["active"]) {
  return useQuery<PosDraftSummary[]>({
    queryKey: activeLocation ? [`${API.pos.drafts.path}?locationId=${activeLocation.id}`] : [],
    enabled: !!activeLocation,
  });
}

export function usePosDrafts(input: {
  session: PosSaleSession;
  cart: PosCart;
  settlement: PosSettlementController;
  inventory: InventoryItem[];
  currency: PosSaleCurrency;
}) {
  const { session, cart, settlement, inventory, currency } = input;
  const { draftCurrency, legacyCurrencyChoices, viewRef } = useDraftMoneyView(currency, session.locations.active?.id);
  const { toast, writesDisabled, editVoucherId } = session;
  const activeLocation = session.locations.active;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [currentDraftId, setCurrentDraftId] = useState<number | null>(null);
  const [lastAutosaved, setLastAutosaved] = useState<Date | null>(null);
  const lastSavedFingerprintRef = useRef<string>("");
  const autoSaveInProgressRef = useRef(false);
  const autoSaveStateRef = useRef<PosAutoSaveState>(emptyAutoSaveState());

  const { data: drafts = [], refetch: refetchDrafts } = useLocationDrafts(activeLocation);
  const content = {
    draftCurrency,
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
  });

  // Keep autoSaveStateRef in sync
  Object.assign(autoSaveStateRef.current, content, {
    activeLocation,
    currentDraftId,
    saveDraftIsPending: saveDraftMutation.isPending,
  });

  // In a multi-currency shop, only explicitly opened drafts may be overwritten.
  useAttachTodaysDraft(drafts, currentDraftId, setCurrentDraftId, legacyCurrencyChoices.length === 1);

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

  const loadDraft = createPosDraftLoader({
    autoSaveInProgressRef,
    savePending: saveDraftMutation.isPending,
    requestedLocation: activeLocation?.id,
    viewRef,
    inventory,
    cart,
    settlement,
    lastSavedFingerprintRef,
    setCurrentDraftId,
    setDialogOpen,
    toast,
  });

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
    onUpdateDraft: writesDisabled
      ? undefined
      : () => {
          if (!autoSaveInProgressRef.current && !saveDraftMutation.isPending) saveDraftMutation.mutate(undefined);
        },
  };
  const dialogProps: PosDraftsDialogProps = {
    open: dialogOpen,
    onOpenChange: setDialogOpen,
    drafts,
    onLoad: (id, source) => void loadDraft(id, source),
    draftCurrency,
    legacyCurrencyChoices,
    deleteDraft: deleteDraftMutation,
    allowDraftMutations: !writesDisabled,
  };
  const hasUnsavedDraft = () => hasUnsavedSale(autoSaveStateRef.current, lastSavedFingerprintRef.current);
  return { header, dialogProps, resetForNewSale, hasUnsavedDraft };
}

/** Auto-attach to today's draft. */
function useAttachTodaysDraft(
  drafts: PosDraftSummary[],
  currentDraftId: number | null,
  setCurrentDraftId: (id: number) => void,
  enabled: boolean
) {
  useEffect(() => {
    if (!enabled || currentDraftId !== null) return;
    if (!Array.isArray(drafts) || drafts.length === 0) return;
    const today = getAppDate();
    const todayDraft = drafts.find((d) => {
      const rawDate = d.updatedAt || d.createdAt;
      if (!rawDate) return false;
      const dateObj = new Date(rawDate);
      if (isNaN(dateObj.getTime())) return false;
      return getAppDate(dateObj) === today;
    });
    if (todayDraft) setCurrentDraftId(todayDraft.id);
  }, [currentDraftId, drafts, setCurrentDraftId, enabled]);
}

function useDraftMoneyView(currency: PosSaleCurrency, locationId: number | undefined) {
  const { baseCurrency, displayCurrency } = useCurrencyContext();
  const draftCurrency = { activeCurrency: currency.activeCurrency, exchangeRate: currency.exchangeRate };
  const legacyCurrencyChoices = Array.from(
    new Set(
      ["USD", baseCurrency, displayCurrency]
        .filter((code): code is string => typeof code === "string")
        .map(normalizeAccountingCurrencyAlias)
        .filter(isSupportedAccountingCurrency)
    )
  );
  const viewRef = useRef({ draftCurrency, legacyCurrencyChoices, locationId: locationId });
  viewRef.current = { draftCurrency, legacyCurrencyChoices, locationId: locationId };
  return { draftCurrency, legacyCurrencyChoices, viewRef };
}

function emptyAutoSaveState(): PosAutoSaveState {
  return {
    activeLocation: null,
    rows: [],
    notes: "",
    isCreditSale: false,
    paymentAccountType: "",
    paymentAccountId: null,
    selectedCustomerId: null,
    currentDraftId: null,
    saveDraftIsPending: false,
  };
}
