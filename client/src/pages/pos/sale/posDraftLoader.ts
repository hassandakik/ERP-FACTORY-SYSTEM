import { getErrorDetails } from "@shared/errorUtils";
import { fetchPosDraft } from "@/lib/api/posSaleReads";
import { posText } from "@/i18n/catalog/pos";
import { projectDraftPrice } from "@shared/posDraftCurrency";
import { posDisplayLineAmount } from "../utils/posCalculations";
import type { DraftMoneyView } from "./posDraftDisplay";
import type { InventoryItem, PosDraftItem, PosDraftSummary } from "../pos-components/posTypes";
import type { PosCart, PosSettlementController } from "./posSaleContracts";
import type { PosSaleSession } from "./usePosSaleSession";

type DraftLoadView = { draftCurrency: DraftMoneyView; legacyCurrencyChoices: string[]; locationId?: number };
type LoadDraftArgs = {
  autoSaveInProgressRef: { current: boolean };
  savePending: boolean;
  requestedLocation?: number;
  viewRef: { current: DraftLoadView };
  inventory: InventoryItem[];
  cart: PosCart;
  settlement: PosSettlementController;
  lastSavedFingerprintRef: { current: string };
  setCurrentDraftId: (id: number) => void;
  setDialogOpen: (open: boolean) => void;
  toast: PosSaleSession["toast"];
};

/** Preserve the requested location and latest viewing rate across the asynchronous fetch. */
export function createPosDraftLoader({
  autoSaveInProgressRef,
  savePending,
  requestedLocation,
  viewRef,
  inventory,
  cart,
  settlement,
  lastSavedFingerprintRef,
  setCurrentDraftId,
  setDialogOpen,
  toast,
}: LoadDraftArgs) {
  return async (draftId: number, legacyCurrency?: string) => {
    if (autoSaveInProgressRef.current || savePending) {
      toast({
        title: posText("pos.draftLoad.saveInProgress"),
        description: posText("pos.draftLoad.waitForSave"),
        variant: "destructive",
      });
      return;
    }
    autoSaveInProgressRef.current = true;
    try {
      const draft = await fetchPosDraft<PosDraftSummary>(draftId);
      const view = viewRef.current;
      if (requestedLocation !== view.locationId) throw new Error("The location changed while loading this draft.");
      const source = resolveDraftSource(draft, legacyCurrency, view.legacyCurrencyChoices);
      const rows = draftRows(draft, inventory, source, view.draftCurrency);
      applyDraft(draft, settlement, cart, rows);
      lastSavedFingerprintRef.current = "";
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
    } finally {
      autoSaveInProgressRef.current = false;
    }
  };
}

function resolveDraftSource(draft: PosDraftSummary, legacyCurrency: string | undefined, choices: string[]): string {
  const source = draft.currencyCode ?? legacyCurrency ?? (choices.length === 1 ? "USD" : null);
  if (!source || !choices.some((code) => code === source)) {
    throw new Error("Select the original currency of this draft before opening it.");
  }
  return source;
}

/** Puts a loaded draft's settlement, note and lines on the screen. */
function applyDraft(
  draft: PosDraftSummary,
  settlement: PosSettlementController,
  cart: PosCart,
  rows: ReturnType<typeof draftRows>
) {
  if (draft.paymentAccountType) settlement.setPaymentAccountType(draft.paymentAccountType);
  if (draft.paymentAccountId) settlement.setPaymentAccountId(String(draft.paymentAccountId));
  settlement.setIsCreditSale(draft.isCreditSale || false);
  if (draft.isCreditSale && draft.paymentAccountId) {
    settlement.setSelectedCustomerId(String(draft.paymentAccountId));
  }
  cart.setNotes(draft.notes || "");
  cart.setRows(rows);
}

/** A draft's lines as grid rows, plus the empty line the grid always ends with. */
function draftRows(draft: PosDraftSummary, inventory: InventoryItem[], source: string, view: DraftMoneyView) {
  const rows = (Array.isArray(draft.items) ? draft.items : []).map((item: PosDraftItem, index: number) => {
    const { rate, rateUSD } = projectDraftPrice(item.rate ?? 0, source, view.activeCurrency, view.exchangeRate);
    const quantity = Number(item.quantity ?? 0);
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Invalid draft quantity.");
    const inventoryItem = inventory.find((i) => i.stockItemId === item.stockItemId);
    return {
      id: String(index + 1),
      itemName: item.stockItemName ?? "",
      stockItemCode: item.stockItemCode || "",
      stockItemId: item.stockItemId,
      quantity,
      rate,
      rateUSD,
      amount: posDisplayLineAmount(view.activeCurrency, quantity, rate),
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
