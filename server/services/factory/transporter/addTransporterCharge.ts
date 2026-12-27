import { db } from "../../../db";
import { factoryTransporterTransactions } from "@shared/schema";
import { postFactoryVoucherTx } from "../factory-voucher-posting/factoryVoucherPosting";
import { eq } from "drizzle-orm";
import type { Decimal } from "decimal.js";
import type { PostingActor } from "../../accounting";

interface AddTransporterChargeInput {
  companyId: number;
  transporterId: number;
  postedAmount: Decimal;
  txDate: string;
  narration: string;
  expenseAccountId: number;
  transporter: { ledgerAccountId: number | null };
  postingActor: PostingActor;
}

export function addTransporterCharge({
  companyId,
  transporterId,
  postedAmount,
  txDate,
  narration,
  expenseAccountId,
  transporter,
  postingActor,
}: AddTransporterChargeInput) {
  return db.transaction(async (trx) => {
    // Phase 22 (C): the transaction row first, then its voucher through the
    // engine (engine-numbered — was TRANS-CHG-{Date.now()}, which the
    // container offload readers could mistake for a TRANS- offload voucher —
    // with the row's posting identity), then the link.
    const [record] = await trx
      .insert(factoryTransporterTransactions)
      .values({
        companyId,
        transporterId,
        txType: "charge",
        amount: postedAmount.toFixed(2),
        txDate: txDate,
        description: narration,
        expenseAccountId,
      })
      .returning();
    const { voucher: v } = await postFactoryVoucherTx(trx, {
      companyId,
      voucherType: "Payment",
      voucherDate: txDate,
      description: narration,
      sourceModule: "ERP",
      source: { sourceType: "factory-transporter-charge", sourceId: record.id, phase: "voucher" },
      actor: postingActor,
      lines: [
        { ledgerAccountId: expenseAccountId, debit: postedAmount, narration },
        { ledgerAccountId: transporter.ledgerAccountId, credit: postedAmount, narration },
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
