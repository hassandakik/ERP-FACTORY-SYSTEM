// Saves (or updates) a POS sale and refreshes what the sale changed. What the
// screen shows afterwards (receipt dialog, WhatsApp sends) is the caller's
// business: it is told through onSaved.
import type { ClientErrorLike } from "@/lib/clientError";
import { SHOW_BROWSER_OFFLINE_CONTROLS } from "@/lib/featureFlags";
import { useMutation } from "@tanstack/react-query";
import type { InvoiceSale } from "../pos-components/InvoiceTemplate";
import type { PosEditVoucher, PosSalePayload, PosToast } from "../pos-components/posTypes";
import { submitPosSale, type PosSaleSubmitContext } from "./submitPosSale";
import {
  announceClosedPeriodCorrection,
  invalidatePosSaleQueries,
  usePinnedCorrectionRevision,
} from "./posSaleSubmissionEffects";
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

type PosSaleResult = Awaited<ReturnType<typeof submitPosSale>>;

/** A new sale whose shop has a WhatsApp group: what to send there. */
function newSaleWhatsAppTarget(
  data: PosSaleResult,
  activeLocation: PosSaleSubmitContext["activeLocation"]
): PosSaleSaved["whatsAppTarget"] {
  const waGroupId =
    activeLocation?.whatsappGroupChatId ||
    (data.location && "whatsappGroupChatId" in data.location ? data.location.whatsappGroupChatId : undefined);
  return waGroupId && data.voucher?.id
    ? { voucherId: data.voucher.id, locationId: activeLocation?.id || data.location?.id }
    : null;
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
  const pinnedCorrectionRevision = usePinnedCorrectionRevision(editVoucherId, editVoucher);

  return useMutation({
    // Only a new ERP POS sale may enter browser capture while the connection is down.
    // Keep edit and supplier-partner mutations on their ordinary network policy.
    networkMode: SHOW_BROWSER_OFFLINE_CONTROLS && !editVoucherId && !isSpCompany ? "always" : "online",
    mutationFn: async (saleData: PosSalePayload) => {
      return await submitPosSale(
        writesDisabled,
        { voucherId: editVoucherId, closedPeriodCorrectionRevision: pinnedCorrectionRevision() },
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

      invalidatePosSaleQueries(data, { activeLocation, editVoucher, editVoucherId, isSpCompany });

      if (announceClosedPeriodCorrection(data, toast, onCorrectionSaved)) return;

      toast({
        title: editVoucherId ? "Sale Updated" : "Sale Saved",
        description: `Sale ${data.voucher?.voucherNumber} has been ${editVoucherId ? "updated" : "saved"} successfully.`,
      });

      onSaved({
        sale: data as InvoiceSale,
        isNew: !editVoucherId,
        whatsAppTarget: editVoucherId ? null : newSaleWhatsAppTarget(data, activeLocation),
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
