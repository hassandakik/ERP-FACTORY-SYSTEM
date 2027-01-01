// Saves (or updates) a POS sale and refreshes what the sale changed. What the
// screen shows afterwards (receipt dialog, WhatsApp sends) is the caller's
// business: it is told through onSaved.
import type { ClientErrorLike } from "@/lib/clientError";
import { SHOW_BROWSER_OFFLINE_CONTROLS } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { useSaveAction } from "@/hooks/use-save-action";
import { isHandledGlobally } from "@/lib/saveErrorToast";
import type { InvoiceSale } from "../sale/posInvoiceSale";
import type { PosEditVoucher, PosSalePayload, PosToast } from "../pos-components/posTypes";
import { submitPosSale, type PosSaleSubmitContext } from "./submitPosSale";
import {
  announceClosedPeriodCorrection,
  invalidatePosSaleQueries,
  usePinnedCorrectionRevision,
} from "./posSaleSubmissionEffects";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, type PosMessageKey, posText } from "@/i18n/catalog/pos";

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
  onQueued?: () => void;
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
  const isOutdatedRequest = (error: ClientErrorLike) =>
    isGoldenCoastPhase6 && error.code === "POSTING_IDEMPOTENCY_CONFLICT";
  const pinnedCorrectionRevision = usePinnedCorrectionRevision(editVoucherId, editVoucher);

  return useSaveAction({
    // Run the explicit offline refusal below instead of pausing unsupported sales.
    networkMode: SHOW_BROWSER_OFFLINE_CONTROLS ? "always" : "online",
    mutationFn: async (saleData: PosSalePayload) => {
      if (
        SHOW_BROWSER_OFFLINE_CONTROLS &&
        isKnownOffline() &&
        (editVoucherId || isSpCompany || isGoldenCoastPhase6 || saleData.shiftId != null)
      ) {
        throw new Error(posText("pos.thisSaleRequiresA"));
      }
      return await submitPosSale({
        writesDisabled,
        edit: { voucherId: editVoucherId, closedPeriodCorrectionRevision: pinnedCorrectionRevision() },
        saleData,
        posUser,
        goldenCoastParentCompanyId,
        isSpCompany,
        isGoldenCoastPhase6,
        activeLocation,
        rows,
      });
    },
    onSaved: (data) => {
      clientSaleIdRef.current = crypto.randomUUID();

      invalidatePosSaleQueries(data, { activeLocation, editVoucher, editVoucherId, isSpCompany });

      if (announceClosedPeriodCorrection(data, toast, onCorrectionSaved)) return;

      announceSavedSale(t, toast, Boolean(editVoucherId), String(data.voucher?.voucherNumber));

      onSaved({
        sale: data as InvoiceSale,
        isNew: !editVoucherId,
        whatsAppTarget: editVoucherId ? null : newSaleWhatsAppTarget(data, activeLocation),
      });
    },
    onFailed: (error, saleData) => {
      if (error.name === "OfflineQueued") {
        if (saleData.clientSaleId === clientSaleIdRef.current) {
          // No receipt, printing, WhatsApp or inventory update until server confirmation.
          clientSaleIdRef.current = crypto.randomUUID();
          onQueued?.();
        }
      } else if (!isHandledGlobally(error) && isOutdatedRequest(error)) clientSaleIdRef.current = crypto.randomUUID();
    },
    errorTitle: (error) => {
      if (error.name === "OfflineQueued") return undefined;
      if (!isOutdatedRequest(error)) return saveFailedMessage(error, editVoucherId);
      return {
        title: t("pos.usePosMutations.saleRequestRefreshed"),
        description: t("pos.usePosMutations.thePreviousSaleRequestNoLonger"),
        variant: "destructive",
      };
    },
  });
}

function saveFailedMessage(
  error: ClientErrorLike,
  editVoucherId: string | undefined
): { title: string; description?: string; variant?: "destructive" | "default" } {
  return {
    title: posText("pos.usePosMutations.saveFailed"),
    description: error.message || (editVoucherId ? posText("pos.failedToUpdateSale") : posText("pos.failedToSaveSale")),
    variant: "destructive",
  };
}

function announceSavedSale(
  t: (key: PosMessageKey, params?: { number: string }) => string,
  toast: PosToast,
  isEdit: boolean,
  number: string
) {
  toast({
    title: t(isEdit ? "pos.submit.saleUpdated" : "pos.submit.saleSaved"),
    description: t(isEdit ? "pos.submit.saleUpdatedDetail" : "pos.submit.saleSavedDetail", {
      number: number,
    }),
  });
}
