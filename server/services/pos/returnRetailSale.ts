import { db } from "../../db";
import { createRetailReturnInTx } from "../retail/retail-sale/retailSaleService";
import {
  validateRetailShiftTx,
  refundRetailPaymentsTx,
  postRetailRefundAccountingTx,
} from "../retail/retail-financial/retailFinancialService";

interface ReturnRetailSaleInput {
  companyId: number;
  saleId: number;
  body: {
    locationId: number;
    idempotencyKey: string;
    notes?: string | undefined;
    items: { saleItemId: number; quantity: number; restock: boolean }[];
    shiftId?: number | undefined;
    refundDestination: "original" | "customer_credit" | "account";
    refundLedgerAccountId?: number | null | undefined;
    refundBankAccountId?: number | null | undefined;
  };
  userId: string;
  requestUsername: string | undefined;
}

export function returnRetailSale({ companyId, saleId, body, userId, requestUsername }: ReturnRetailSaleInput) {
  return db.transaction(async (tx) => {
    const returned = await createRetailReturnInTx(tx, {
      companyId,
      saleId,
      locationId: body.locationId,
      idempotencyKey: body.idempotencyKey,
      notes: body.notes ?? null,
      items: body.items,
      userId,
    });
    if (!returned.replayed) {
      const shift = await validateRetailShiftTx(tx, {
        companyId,
        locationId: body.locationId,
        userId,
        shiftId: body.shiftId ?? null,
      });
      const refunds = await refundRetailPaymentsTx(tx, {
        companyId,
        saleId,
        locationId: body.locationId,
        shiftId: shift?.id ?? null,
        refundAmount: returned.refundAmount,
        idempotencyKey: body.idempotencyKey,
        destination: body.refundDestination,
        refundAccount: { ledgerAccountId: body.refundLedgerAccountId, bankAccountId: body.refundBankAccountId },
        userId,
      });
      const refundPosting = await postRetailRefundAccountingTx(tx, {
        companyId,
        locationId: body.locationId,
        saleId,
        sourceType: "retail-pos-return",
        sourceId: String(returned.returnId),
        idempotencyKey: `retail-pos-return:${returned.returnId}`,
        refundAmount: returned.refundAmount,
        refundTaxAmount: returned.refundTaxAmount,
        restoredCost: returned.costValue,
        refunds,
        userId,
        username: requestUsername ?? null,
      });
      // Wave 17 (D): what the refund journal did not put back on Retail inventory.
      await returned.stockValue?.post({
        kind: "return",
        sourceId: returned.returnId,
        description: `Retail return #${returned.returnId} for sale #${saleId}`,
        actor: { userId, username: requestUsername ?? null },
        alreadyDebited: refundPosting.costReversed ? returned.costValue : undefined,
      });
    }
    return returned;
  });
}
