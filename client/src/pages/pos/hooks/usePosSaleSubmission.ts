// Saves (or updates) a POS sale and refreshes what the sale changed. What the
// screen shows afterwards (receipt dialog, WhatsApp sends) is the caller's
// business: it is told through onSaved.
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import type { ClientErrorLike } from "@/lib/clientError";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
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
  onQueued?: () => void;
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
}: UsePosSaleSubmissionParams) {
  const { t } = useModuleTranslation(posCatalog);

  return useMutation({
    // Run the explicit offline refusal below instead of pausing unsupported sales.
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (saleData: PosSalePayload) => {
      if (OFFLINE_MODE_ENABLED && isKnownOffline() &&
          (editVoucherId || isSpCompany || isGoldenCoastPhase6 || saleData.shiftId != null)) {
        throw new Error("This sale requires a live connection to verify its shift, company or original receipt.");
      }
      return await submitPosSale(
        writesDisabled,
        editVoucherId,
        saleData,
        posUser,
        goldenCoastParentCompanyId,
        isSpCompany,
        isGoldenCoastPhase6,
        activeLocation,
        rows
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
    onError: (error: ClientErrorLike, saleData: PosSalePayload) => {
      if (error.name === "OfflineQueued") {
        if (saleData.clientSaleId === clientSaleIdRef.current) {
          // No receipt, printing, WhatsApp or inventory update until server confirmation.
          clientSaleIdRef.current = crypto.randomUUID();
          onQueued?.();
        }
        return;
      }
      if (error._handledGlobally) return;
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
