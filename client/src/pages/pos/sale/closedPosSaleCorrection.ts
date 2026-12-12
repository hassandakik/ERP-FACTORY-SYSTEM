// Editing a POS sale from a locked period posts a separate current-period
// correction voucher instead of replacing the historical receipt.
import { confirmAction } from "@/components/ConfirmHost";
import type { PosEditVoucher } from "../pos-components/posTypes";
import type { PosSaleSession } from "./usePosSaleSession";

type ClosedPeriodEditVoucher = PosEditVoucher & {
  closedPosPriceCorrection: NonNullable<PosEditVoucher["closedPosPriceCorrection"]>;
};

/** The sale being edited belongs to a locked period and is corrected in the current one. */
export function isClosedPeriodEdit(
  editVoucher: PosEditVoucher | null | undefined
): editVoucher is ClosedPeriodEditVoucher {
  return Boolean(editVoucher?.closedPosPriceCorrection);
}

export function confirmClosedPosSaleCorrection(editVoucher: ClosedPeriodEditVoucher) {
  return confirmAction({
    title: "Post correction in the current period",
    description: `This sale belongs to a period locked through ${editVoucher.closedPosPriceCorrection.closedThrough}. The quantity, price, cost and payment differences will be posted on today's accounting date. The historical receipt remains unchanged. Continue?`,
  });
}

/** After a correction is saved: clear the cart and open the vouchers list. */
export function closedPosSaleCorrectionSaved(resetCart: () => void, session: PosSaleSession) {
  return () => {
    resetCart();
    // The correction is a separate accounting voucher, not a replacement receipt.
    session.navigate("/vouchers");
  };
}

export function closedSaleCancelled(editVoucher: PosEditVoucher | null | undefined) {
  return Boolean(editVoucher?.closedPosPriceCorrection?.cancelled);
}
