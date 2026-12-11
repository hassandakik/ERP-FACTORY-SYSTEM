// Save / Update the sale: check it, send it, and keep its request identity.
import { useRef } from "react";
import { API } from "@/lib/api/endpoints";
import { useQuery } from "@tanstack/react-query";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { fetchCurrentPosShift } from "@/lib/api/posSaleReads";
import type { PosShift } from "../pos-components/posTypes";
import { usePosSaleSubmission, type PosSaleSaved } from "../hooks/usePosSaleSubmission";
import type { PosCart, PosSaleCurrency, PosSaveAction, PosSettlementController } from "./posSaleContracts";
import type { PosSaleSession } from "./usePosSaleSession";
import { preparePosSale } from "./preparePosSale";
import { confirmAction } from "@/components/ConfirmHost";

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
}): PosSaleCheckout {
  const { session, cart, settlement, currency } = input;
  const { posUser, editVoucherId, editVoucher, isSpCompany, goldenCoast, toast } = session;
  const activeLocation = session.locations.active;
  const clientSaleIdRef = useRef<string>(crypto.randomUUID());

  const { data: currentShift } = useQuery<PosShift | null>({
    queryKey: posUser && activeLocation ? [API.pos.currentShift.path, { locationId: activeLocation.id }] : [],
    queryFn: async () => (activeLocation ? fetchCurrentPosShift<PosShift>(activeLocation.id) : null),
    enabled: !!posUser && !!activeLocation,
    refetchInterval: visibleTabInterval(60_000),
  });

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
    onQueued: cart.reset,
    onCorrectionSaved: () => {
      cart.reset();
      // The correction is a separate accounting voucher, not a replacement receipt.
      session.navigate("/vouchers");
    },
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
      if (
        editVoucher?.closedPosPriceCorrection &&
        !(await confirmAction({
          title: "Post correction in the current period",
          description: `This sale belongs to a period locked through ${editVoucher.closedPosPriceCorrection.closedThrough}. The quantity, price, cost and payment differences will be posted on today's accounting date. The historical receipt remains unchanged. Continue?`,
        }))
      )
        return;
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
      onSave: save,
      pending: saveMutation.isPending,
      blocked:
        goldenCoast.saveDisabled ||
        session.writesDisabled ||
        editNotReady ||
        Boolean(editVoucher?.closedPosPriceCorrection?.cancelled),
      hasValidItems: cart.hasValidItems,
    },
    renewRequestId: () => {
      clientSaleIdRef.current = crypto.randomUUID();
    },
  };
}
