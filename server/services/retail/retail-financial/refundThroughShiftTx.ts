import type { DbTransaction } from "../../../db";
import { refundRetailPaymentsTx } from "./refundRetailPaymentsTx";
import { validateRetailShiftTx } from "./validateRetailShiftTx";

/** Refunds a sale's tenders from the drawer of the cashier's shift, which must be open at that location. */
export async function refundThroughShiftTx(tx: DbTransaction, refund: Parameters<typeof refundRetailPaymentsTx>[1]) {
  const shift = await validateRetailShiftTx(tx, {
    companyId: refund.companyId,
    locationId: refund.locationId,
    userId: refund.userId,
    shiftId: refund.shiftId,
  });
  return await refundRetailPaymentsTx(tx, { ...refund, shiftId: shift?.id ?? null });
}
