// Extracted from ./useRetailPOSState.ts
import { retailCartWithinStock } from "./useRetailCartState";
import type { CartLine, RetailPaymentDraft } from "./retailPosTypes";
import type { RetailCartPreview } from "./retailTypes";
import { posText } from "@/i18n/catalog/pos";

/** Whether the cashier may press Complete Sale: priced cart in stock, valid discount and a settlement. */
export function canCompleteRetailSale(input: {
  cart: readonly CartLine[];
  preview: RetailCartPreview | null;
  previewQuery: { isFetching: boolean; isError: boolean };
  salePending: boolean;
  discountReady: boolean;
  payment: RetailPaymentDraft | null;
}): boolean {
  return Boolean(
    input.cart.length &&
    input.preview &&
    !input.previewQuery.isFetching &&
    !input.previewQuery.isError &&
    !input.salePending &&
    retailCartWithinStock(input.cart) &&
    input.discountReady &&
    input.payment
  );
}

/** The payments must settle the authoritative total, and cash tendered must cover the cash payment. */
export function assertRetailSalePayments(payments: readonly RetailPaymentDraft[], totalAmount: number): void {
  const paymentTotal = payments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  if (Math.abs(paymentTotal - totalAmount) > 0.005) {
    throw new Error(posText("pos.paymentsMustEqualThe"));
  }
  if (
    payments.some(
      (payment) =>
        payment.method === "cash" &&
        payment.tenderedAmount != null &&
        Number(payment.tenderedAmount) + 0.000001 < Number(payment.amount)
    )
  ) {
    throw new Error(posText("pos.cashTenderedCannotBe"));
  }
}
