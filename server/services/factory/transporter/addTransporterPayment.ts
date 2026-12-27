import { db } from "../../../db";
import { factoryTransporterTransactions } from "@shared/schema";
import { postFactoryVoucherTx } from "../factory-voucher-posting/factoryVoucherPosting";
import { eq } from "drizzle-orm";
import type { Decimal } from "decimal.js";
import type { PostingActor } from "../../accounting";

interface AddTransporterPaymentInput {
  companyId: number;
  transporterId: number;
  postedAmount: Decimal;
  txDate: string;
  narration: string;
  cashAccountId: number;
  transporter: { ledgerAccountId: number | null };
  postingActor: PostingActor;
}

export function addTransporterPayment({
  companyId,
  transporterId,
  postedAmount,
  txDate,
  narration,
  cashAccountId,
  transporter,
  postingActor,
}: AddTransporterPaymentInput) {
  return db.transaction(async (trx) => {
    // Phase 22 (C): the transaction row first, then its voucher through the
    // engine (engine-numbered — was TRANS-PAY-{Date.now()}, which the
    // container offload readers could mistake for a TRANS- offload voucher —
    // with the row's posting identity), then the link.
    const [record] = await trx
      .insert(factoryTransporterTransactions)
      .values({
        companyId,
        transporterId,
        txType: "payment",
        amount: postedAmount.toFixed(2),
        txDate: txDate,
        description: narration,
        cashAccountId,
      })
      .returning();
    const { voucher: v } = await postFactoryVoucherTx(trx, {
      companyId,
      voucherType: "Payment",
      voucherDate: txDate,
      description: narration,
      sourceModule: "ERP",
      source: { sourceType: "factory-transporter-payment", sourceId: record.id, phase: "voucher" },
      actor: postingActor,
      lines: [
        { ledgerAccountId: transporter.ledgerAccountId, debit: postedAmount, narration },
        { ledgerAccountId: cashAccountId, credit: postedAmount, narration },
      ],
    });
    const [linked] = await trx
      .update(factoryTransporterTransactions)
      .set({ voucherId: v.id })
      .where(eq(factoryTransporterTransactions.id, record.id))
      .returning();
    return linked;
  });
}
