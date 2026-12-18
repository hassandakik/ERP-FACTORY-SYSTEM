// Save / Update the sale: check it, send it, and keep its request identity.
import { useRef } from "react";
import { usePosSaleSubmission, type PosSaleSaved } from "../hooks/usePosSaleSubmission";
import type { PosCart, PosSaleCurrency, PosSaveAction, PosSettlementController } from "./posSaleContracts";
import type { PosSaleSession } from "./usePosSaleSession";
import { preparePosSale } from "./preparePosSale";
import {
  closedPosSaleCorrectionSaved,
  confirmClosedPosSaleCorrection,
  closedSaleCancelled,
  isClosedPeriodEdit,
} from "./closedPosSaleCorrection";
import { useCurrentPosShift } from "./useCurrentPosShift";
import { voidAsync } from "@/lib/voidAsync";

export interface PosSaleCheckout {
  /** The Save / Update button. */
  action: PosSaveAction;
  /** A new transaction never reuses the request identity of an earlier attempt. */
  renewRequestId: () => void;
}

export function usePosSaleCheckout(input: {
  session: PosSaleSession;
  cart: PosCart;
  settlement: PosSettlementController;
  currency: PosSaleCurrency;
  /** Puts the cursor on a line the save refused. */
  focusLine: (row: number) => void;
  onSaved: (saved: PosSaleSaved) => void;
  onQueued?: () => void;
}): PosSaleCheckout {
  const { session, cart, settlement, currency } = input;
  const { posUser, editVoucherId, editVoucher, isSpCompany, goldenCoast, toast } = session;
  const activeLocation = session.locations.active;
  const clientSaleIdRef = useRef<string>(crypto.randomUUID());

  const { data: currentShift } = useCurrentPosShift(posUser, activeLocation);

  const saveMutation = usePosSaleSubmission({
    activeLocation,
    posUser,
    editVoucherId,
    editVoucher,
    isSpCompany,
    isGoldenCoastPhase6: goldenCoast.phase6,
    goldenCoastParentCompanyId: goldenCoast.parentCompanyId,
    clientSaleIdRef,
    rows: cart.rows,
    writesDisabled: session.writesDisabled,
    toast,
    onSaved: input.onSaved,
    onQueued: input.onQueued ?? cart.reset,
    onCorrectionSaved: closedPosSaleCorrectionSaved(cart.reset, session),
  });

  const save = async () => {
    const check = preparePosSale({
      rows: cart.rows,
      notes: cart.notes,
      isCreditSale: settlement.isCreditSale,
      paymentAccountType: settlement.paymentAccountType,
      paymentAccountId: settlement.paymentAccountId,
      selectedCustomerId: settlement.selectedCustomerId,
      saleDate: settlement.saleDate,
      activeCurrency: currency.activeCurrency,
      exchangeRate: currency.exchangeRate,
      activeLocation,
      editVoucherId,
      editVoucher,
      posUser,
      currentShift,
      clientSaleId: clientSaleIdRef.current,
      isSpCompany,
      goldenCoast,
    });
    if (check.ok) {
      if (isClosedPeriodEdit(editVoucher) && !(await confirmClosedPosSaleCorrection(editVoucher))) return;
      saveMutation.mutate(check.payload);
      return;
    }
    toast({ title: check.title, description: check.description, variant: "destructive" });
    if (check.invalidRow !== undefined) input.focusLine(check.invalidRow);
  };

  // Never enable Update until the original receipt and its location are loaded.
  const editNotReady = Boolean(editVoucherId && (!editVoucher || activeLocation?.id !== editVoucher.locationId));
  return {
    action: {
      onSave: voidAsync(save),
      pending: saveMutation.isPending,
      blocked: goldenCoast.saveDisabled || session.writesDisabled || editNotReady || closedSaleCancelled(editVoucher),
      hasValidItems: cart.hasValidItems,
    },
    renewRequestId: () => {
      clientSaleIdRef.current = crypto.randomUUID();
    },
  };
}
