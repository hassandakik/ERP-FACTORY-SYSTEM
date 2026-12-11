// Extracted from ./rentalPaymentPostingServicePostGroupCore.ts
import { db } from "../../db";
import { propertyMonthlyLedger } from "@shared/schema";
import { inArray } from "drizzle-orm";
import Decimal from "decimal.js";
import { toMoney } from "../../lib/money";
import { findOrCreateLedgerAccount } from "../../routes/rental/shared";
import { type ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import {
  loadKitwePayableLines,
  type KitwePayableAllocation,
  type RentalPayableSettlementScope,
} from "./kitweRentPayableSettlement";
import { rentalPaymentVoucherSuffix } from "./rentalPostingIdentity";
import type { RentalPostingError } from "./rentalPaymentPostingServiceTypes";
import type { loadRentalPaymentGroupForPosting } from "./loadRentalPaymentGroupForPosting";

type ShopRentPostingContext = Awaited<ReturnType<typeof loadRentalPaymentGroupForPosting>>;
type PostingTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Accrued payable settled at each month's booked rate (non-USD calendar-month
 * rent): the months being settled and the contract/currency they belong to.
 */
export type BookedRentPayableSettlement = {
  allocations: KitwePayableAllocation[];
  scope: RentalPayableSettlementScope;
};

/** Debit line(s) settling Accrued Rent Payable for the accrued portion of a payment. */
async function accruedRentPayableLines(
  tx: PostingTx,
  args: Pick<ShopRentPostingContext, "companyId" | "narration" | "line"> & {
    accrualAmt: Decimal;
    bookedPayable: BookedRentPayableSettlement | undefined;
  }
): Promise<ErpVoucherLine[]> {
  const { companyId, accrualAmt, bookedPayable, narration, line } = args;
  const accPayId = await findOrCreateLedgerAccount(tx, companyId, "Accrued Rent Payable", "Liability", "ACC-RENT-PAY");
  if (bookedPayable?.allocations.length) {
    return loadKitwePayableLines(tx, accPayId, bookedPayable.allocations, narration, bookedPayable.scope);
  }
  return [line(accPayId, "debit", accrualAmt.toFixed(2), narration)];
}

export async function postShopRentPaymentGroup(
  {
    totalAmountStr,
    paymentDate,
    groupId,
    line,
    cashAccountId,
    narration,
    companyId,
    post,
    shopExpenseAccountName,
  }: Pick<
    Awaited<ReturnType<typeof loadRentalPaymentGroupForPosting>>,
    | "totalAmountStr"
    | "paymentDate"
    | "groupId"
    | "line"
    | "cashAccountId"
    | "narration"
    | "companyId"
    | "post"
    | "shopExpenseAccountName"
  >,
  accrualAmt: Decimal,
  advanceAmt: Decimal,
  prepaidAmt: Decimal,
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  advanceExpectedAmt: Decimal,
  advanceLedgerIds: number[],
  prepaidLedgerIds: number[],
  accrualLedgerIds: number[],
  bookedPayable?: BookedRentPayableSettlement
): Promise<number | null> {
  const sumCheck = accrualAmt.plus(advanceAmt).plus(prepaidAmt);
  if (sumCheck.minus(toMoney(totalAmountStr)).abs().gt("0.005")) {
    const error: RentalPostingError = new Error("RENTAL_PAYMENT_CLASSIFICATION_AMOUNT_MISMATCH");
    error.status = 409;
    throw error;
  }

  // RENT- / ADV-REC- numbers are kept (deterministic, read by the payment
  // deletion service to find the recognition journal).
  const voucherNum = `RENT-${paymentDate.replace(/-/g, "")}-${rentalPaymentVoucherSuffix(groupId)}`;
  const payLines: ErpVoucherLine[] = [line(cashAccountId, "credit", totalAmountStr, narration)];
  if (accrualAmt.gt(0.005)) {
    payLines.push(...(await accruedRentPayableLines(tx, { companyId, accrualAmt, bookedPayable, narration, line })));
  }
  if (advanceAmt.gt(0.005)) {
    const advId = await findOrCreateLedgerAccount(tx, companyId, "Advance Rent Paid", "Asset", "ADV-RENT-PAID");
    payLines.push(line(advId, "debit", advanceAmt.toFixed(2), narration));
  }
  if (prepaidAmt.gt(0.005)) {
    const prepId = await findOrCreateLedgerAccount(tx, companyId, "Prepaid Rent", "Asset", "PREPAID-RENT");
    payLines.push(line(prepId, "debit", prepaidAmt.toFixed(2), narration));
  }
  const v = await post({
    voucherNumber: voucherNum,
    voucherType: "Payment",
    description: narration,
    phase: "payment",
    lines: payLines,
    useKitweBookedPayable: !!bookedPayable?.allocations.length,
  });

  let recognitionVoucherId: number | null = null;
  if (advanceAmt.gt(0.005)) {
    const recNarr = `Advance rent recognition - ${narration}`;
    const expId = await findOrCreateLedgerAccount(
      tx,
      companyId,
      shopExpenseAccountName,
      "Indirect Expense",
      "SHOP-RENT-EXP"
    );
    const advId = await findOrCreateLedgerAccount(tx, companyId, "Advance Rent Paid", "Asset", "ADV-RENT-PAID");
    const rv = await post({
      voucherNumber: `ADV-REC-${paymentDate.replace(/-/g, "")}-${rentalPaymentVoucherSuffix(groupId)}`,
      voucherType: "Journal",
      description: recNarr,
      phase: "advance-recognition",
      lines: [
        // Recognize ALL due rent once, including the yet-unpaid portion.
        // The new payment clears the advance asset. A later payment debits
        // the credited AP rather than generating another expense voucher.
        line(expId, "debit", advanceExpectedAmt.toFixed(2), recNarr),
        line(advId, "credit", advanceAmt.toFixed(2), recNarr),
        ...(advanceExpectedAmt.minus(advanceAmt).gt("0.005")
          ? [
              line(
                await findOrCreateLedgerAccount(tx, companyId, "Accrued Rent Payable", "Liability", "ACCR-RENT-PAY"),
                "credit",
                advanceExpectedAmt.minus(advanceAmt).toFixed(2),
                recNarr
              ),
            ]
          : []),
      ],
    });
    recognitionVoucherId = rv.id;
  }

  if (advanceLedgerIds.length > 0) {
    await tx
      .update(propertyMonthlyLedger)
      .set({
        usedAdvanceAccount: true,
        usedPrepaidAccount: false,
        accrualVoucherId: recognitionVoucherId,
      })
      .where(inArray(propertyMonthlyLedger.id, advanceLedgerIds));
  }
  if (prepaidLedgerIds.length > 0) {
    await tx
      .update(propertyMonthlyLedger)
      .set({ usedPrepaidAccount: true, usedAdvanceAccount: false })
      .where(inArray(propertyMonthlyLedger.id, prepaidLedgerIds));
  }
  if (accrualLedgerIds.length > 0) {
    await tx
      .update(propertyMonthlyLedger)
      .set({ usedPrepaidAccount: false, usedAdvanceAccount: false })
      .where(inArray(propertyMonthlyLedger.id, accrualLedgerIds));
  }

  return v.id;
}
