// Saves (or updates) a POS sale and refreshes what the sale changed. What the
// screen shows afterwards (receipt dialog, WhatsApp sends) is the caller's
// business: it is told through onSaved.
import type { ClientErrorLike } from "@/lib/clientError";
import { SHOW_BROWSER_OFFLINE_CONTROLS } from "@/lib/featureFlags";
import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { queryClient, invalidateCustomerBalances, keyStartsWith } from "@/lib/queryClient";
import { invalidateLocationInventoryQueries } from "@/api/inventoryApi";
import type { InvoiceSale } from "../pos-components/InvoiceTemplate";
import type { Location, PosEditVoucher, PosSalePayload, PosToast } from "../pos-components/posTypes";
import { submitPosSale, type PosSaleSubmitContext } from "./submitPosSale";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

/** A saved sale as the screen needs it. */
export interface PosSaleSaved {
  sale: InvoiceSale;
  /** False when an existing receipt was updated. */
  isNew: boolean;
  /** A new sale whose shop has a WhatsApp group: what to send there. */
  whatsAppTarget: { voucherId: number; locationId: number } | null;
}

export interface UsePosSaleSubmissionParams extends PosSaleSubmitContext {
  editVoucher?: PosEditVoucher | null;
  /** The request identity of the sale being rung up; renewed after every save. */
  clientSaleIdRef: React.MutableRefObject<string>;
  toast: PosToast;
  onSaved: (saved: PosSaleSaved) => void;
  onQueued: () => void;
  /** A correction is not a replacement POS receipt; never print it as one. */
  onCorrectionSaved?: () => void;
}

export function usePosSaleSubmission({
  activeLocation,
  posUser,
  editVoucherId,
  editVoucher,
  isSpCompany,
  isGoldenCoastPhase6,
  goldenCoastParentCompanyId,
  clientSaleIdRef,
  rows,
  writesDisabled = false,
  toast,
  onSaved,
  onQueued,
  onCorrectionSaved,
}: UsePosSaleSubmissionParams) {
  const { t } = useModuleTranslation(posCatalog);
  // Pin the loaded correction revision to this editing session. A background
  // refetch must not authorize a stale cart against a newer revision.
  const revisionRef = useRef<{ id: string; revision: number } | null>(null);
  if (!editVoucherId) revisionRef.current = null;
  else if (editVoucher?.closedPosPriceCorrection && revisionRef.current?.id !== editVoucherId) {
    revisionRef.current = { id: editVoucherId, revision: editVoucher.closedPosPriceCorrection.revision };
  }

  return useMutation({
    // Only a new ERP POS sale may enter browser capture while the connection is down.
    // Keep edit and supplier-partner mutations on their ordinary network policy.
    networkMode: SHOW_BROWSER_OFFLINE_CONTROLS && !editVoucherId && !isSpCompany ? "always" : "online",
    mutationFn: async (saleData: PosSalePayload) => {
      return await submitPosSale(
        writesDisabled,
        editVoucherId,
        saleData,
        posUser,
        goldenCoastParentCompanyId,
        isSpCompany,
        isGoldenCoastPhase6,
        activeLocation,
        rows,
        revisionRef.current?.id === editVoucherId ? revisionRef.current?.revision : undefined
      );
    },
    onSuccess: async (data) => {
      clientSaleIdRef.current = crypto.randomUUID();

      const locationId = activeLocation?.id || data.location?.id || editVoucher?.locationId;
      if (isSpCompany) {
        void queryClient.invalidateQueries({ queryKey: [API.sp.stock.path] });
        void queryClient.invalidateQueries({ queryKey: [API.sp.goldenCoastCashTransferReadiness.path] });
      } else invalidateLocationInventoryQueries(locationId);
      void queryClient.invalidateQueries({ queryKey: [API.vouchers.root.path] });
      if (editVoucherId)
        void queryClient.invalidateQueries({ queryKey: [`${API.vouchers.root.path}/${editVoucherId}`] });
      if (isSpCompany) {
        void queryClient.invalidateQueries({ predicate: keyStartsWith(API.sp.profitReport.path) });
      }
      invalidateCustomerBalances(data?.voucher?.customerId ?? undefined);

      if (data.closedPeriodCorrection === true) {
        toast({
          title: "Closed-period correction saved",
          description: data.message + " Difference: USD " + data.correctionAmount,
        });
        onCorrectionSaved?.();
        return;
      }

      toast({
        title: editVoucherId ? "Sale Updated" : "Sale Saved",
        description: `Sale ${data.voucher?.voucherNumber} has been ${editVoucherId ? "updated" : "saved"} successfully.`,
      });

      const waGroupId =
        (activeLocation as unknown as (Location | null) & { whatsappGroupChatId: unknown })?.whatsappGroupChatId ||
        (data.location as unknown as { whatsappGroupChatId: unknown })?.whatsappGroupChatId;
      onSaved({
        sale: data as InvoiceSale,
        isNew: !editVoucherId,
        whatsAppTarget:
          !editVoucherId && waGroupId && data.voucher?.id
            ? { voucherId: data.voucher.id, locationId: activeLocation?.id || data.location?.id }
            : null,
      });
    },
    onError: (error: ClientErrorLike) => {
      if (error.name === "OfflineQueued") {
        // The global handler shows Saved offline. Clear the accepted cart so a
        // reconnect cannot leave the cashier with the same cart ready to submit again.
        clientSaleIdRef.current = crypto.randomUUID();
        onQueued();
        return;
      }

      if (isGoldenCoastPhase6 && error.code === "POSTING_IDEMPOTENCY_CONFLICT") {
        clientSaleIdRef.current = crypto.randomUUID();
        toast({
          title: t("pos.usePosMutations.saleRequestRefreshed"),
          description: t("pos.usePosMutations.thePreviousSaleRequestNoLonger"),
          variant: "destructive",
        });
        return;
      }
      toast({
        title: t("pos.usePosMutations.saveFailed"),
        description: error.message || `Failed to ${editVoucherId ? "update" : "save"} sale`,
        variant: "destructive",
      });
    },
  });
}
