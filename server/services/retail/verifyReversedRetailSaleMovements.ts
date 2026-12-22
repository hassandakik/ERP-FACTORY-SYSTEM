import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  accountingPostingRequests, retailPosPayments, retailPosReturns, retailPosSaleItems,
  retailPosSales, retailStockMovements, retailStockOperations, voucherEntries, vouchers,
} from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal, toMoney } from "../../lib/money";

type Movement = typeof retailStockMovements.$inferSelect;
type Sale = typeof retailPosSales.$inferSelect;
type Payment = typeof retailPosPayments.$inferSelect;

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error("Original Retail purchase correction refused: " + message);
}

function positiveId(value: unknown): number {
  const n = Number(value);
  check(Number.isSafeInteger(n) && n > 0 && String(n) === String(value), "invalid POS reversal identity");
  return n;
}

function verifyPayments(sale: Sale, payments: Payment[]) {
  const paid = payments.filter(row => row.paymentType === "payment");
  const refunded = payments.filter(row => row.paymentType === "refund");
  check(paid.length + refunded.length === payments.length &&
    payments.every(row => row.locationId === sale.locationId && toMoney(row.amount).gt(0)) &&
    paid.reduce((sum, row) => sum.plus(row.amount), new MoneyDecimal(0)).eq(sale.totalAmount),
    "original POS payment history does not reconcile");
  const originals = new Map(paid.map(row => [row.id, row]));
  const totals = new Map<number, ReturnType<typeof toMoney>>();
  for (const refund of refunded) {
    const original = originals.get(refund.relatedPaymentId ?? 0);
    check(original && refund.method === original.method &&
      (original.method === "credit" ? refund.ledgerAccountId == null && refund.bankAccountId == null :
        refund.ledgerAccountId === original.ledgerAccountId && refund.bankAccountId === original.bankAccountId),
      "POS refund is not linked to the original payment account");
    totals.set(original.id, (totals.get(original.id) ?? new MoneyDecimal(0)).plus(refund.amount));
  }
  check(paid.every(row => (totals.get(row.id) ?? new MoneyDecimal(0)).eq(row.amount)),
    "POS payments were not completely reversed");
}

/** Prove either the original Daybook sale voucher was retired by the
 * source-owned deletion workflow, or the original sale and POS cancellation
 * are still posted and exactly offset on every accounting target. */
async function verifyAccounting(tx: DbTransaction, sale: Sale): Promise<"deleted" | "canceled"> {
  const companyId = sale.companyId;
  const sourceId = String(sale.id);
  const [original] = await tx.select().from(vouchers).where(and(
    eq(vouchers.companyId, companyId), eq(vouchers.id, sale.accountingVoucherId ?? 0)));
  check(original && original.sourceModule === "Retail" && original.voucherType === "Journal" &&
    original.postedByEngine && !original.optional && !original.reversalOfVoucherId &&
    original.locationId === sale.locationId && original.currency === "USD",
    "original POS accounting voucher is missing or invalid");
  const postings = await tx.select({ marker: accountingPostingRequests, voucher: vouchers })
    .from(accountingPostingRequests).innerJoin(vouchers, and(
      eq(vouchers.id, accountingPostingRequests.voucherId), eq(vouchers.companyId, companyId)))
    .where(and(eq(accountingPostingRequests.companyId, companyId),
      eq(accountingPostingRequests.sourceId, sourceId),
      inArray(accountingPostingRequests.sourceType, ["retail-pos-sale", "retail-pos-cancel", "retail-stock-cancel"])));
  const salePosting = postings.filter(row => row.marker.sourceType === "retail-pos-sale");
  check(salePosting.length === 1 && salePosting[0].voucher.id === original.id,
    "original POS posting identity cannot be verified");
  const active = postings.filter(row => !row.voucher.deletedAt);
  const relatedIds = postings.map(row => row.voucher.id);
  const [extraReversal] = await tx.select({ id: vouchers.id }).from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), inArray(vouchers.reversalOfVoucherId, relatedIds),
      isNull(vouchers.deletedAt))).limit(1);
  check(!extraReversal, "POS accounting has an additional live reversal");
  const number = "RETAIL-SALE-" + sale.id;
  if (original.deletedAt) {
    check(original.voucherNumber === number + "~DEL" + original.id &&
      salePosting[0].marker.idempotencyKey === "retail-pos-sale:" + sale.id + "#retired:" + original.id &&
      postings.length === 1 && active.length === 0,
      "deleted POS voucher was not retired through its full stock reversal");
    return "deleted";
  }

  check(original.voucherNumber === number &&
    salePosting[0].marker.idempotencyKey === "retail-pos-sale:" + sale.id &&
    active.length === postings.length && active.filter(row => row.marker.sourceType === "retail-pos-cancel").length === 1 &&
    active.filter(row => row.marker.sourceType === "retail-stock-cancel").length <= 1 &&
    active.every(row => row.voucher.sourceModule === "Retail" && row.voucher.voucherType === "Journal" &&
      row.voucher.currency === "USD" && row.voucher.postedByEngine && !row.voucher.optional &&
      !row.voucher.reversalOfVoucherId &&
      row.marker.idempotencyKey === row.marker.sourceType + ":" + sourceId),
    "POS cancellation accounting is incomplete or inconsistent");
  const entries = await tx.select().from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), inArray(voucherEntries.voucherId, relatedIds)));
  verifyOffsettingEntries(entries, active);
  return "canceled";
}

function verifyOffsettingEntries(
  entries: (typeof voucherEntries.$inferSelect)[],
  active: { voucher: { id: number } }[]
) {
  const net = new Map<string, ReturnType<typeof toMoney>>();
  for (const entry of entries) {
    const accounts = [
      ["ledger", entry.ledgerAccountId], ["bank", entry.bankAccountId], ["customer", entry.customerId],
    ].filter(([, value]) => value != null);
    check(accounts.length === 1 && !entry.supplierId && !entry.factorySupplierId &&
      !entry.employeeId && !entry.fixedAssetId && entry.transactionCurrency === "USD",
      "unexpected account or currency on POS reversal");
    const key = accounts[0].join(":");
    net.set(key, (net.get(key) ?? new MoneyDecimal(0)).plus(toMoney(entry.debitAmount).minus(toMoney(entry.creditAmount))));
  }
  check(entries.length > 0 && active.every(row => entries.some(entry => entry.voucherId === row.voucher.id)) &&
    [...net.values()].every(value => value.isZero()), "POS cancellation does not fully offset original accounting");
}

function verifiedStockPair(
  rows: Movement[],
  item: typeof retailPosSaleItems.$inferSelect,
  sale: Sale,
  variantId: number,
  companyId: number
) {
  const saleId = sale.id;
  const original = rows.filter(row => row.eventKey === "sale:" + saleId + ":" + item.id);
  const restores = rows.filter(row => row.movementType === "cancellation" && row.metadata.saleItemId === item.id);
  const out = original[0];
  const restored = restores[0];
  check(original.length === 1 && restores.length === 1 &&
    out.movementType === "sale" && out.metadata.saleItemId === item.id &&
    matchesSaleScope(out, sale.locationId, variantId, companyId) &&
    matchesSaleScope(restored, sale.locationId, variantId, companyId) &&
    out.id < restored.id && toMoney(item.quantity).gt(0) &&
    toMoney(out.quantityDelta).eq(toMoney(item.quantity).negated()) &&
    toMoney(restored.quantityDelta).eq(item.quantity),
    "POS cancellation did not restore the exact original item and quantity");
  return { out, restored };
}

/** The purchase correction holds the variant/inventory locks. Do not acquire
 * sale/voucher locks in reverse order: a concurrent cancellation may be waiting
 * on stock. Only committed, fully reversed sales qualify. Keep every movement
 * in the provenance chain; return the IDs whose reversal has been proven. */
export async function verifyReversedRetailSaleMovementsTx(
  tx: DbTransaction, companyId: number, variantId: number, movements: Movement[]
): Promise<Set<number>> {
  const bySale = new Map<number, Movement[]>();
  for (const row of movements.filter(move => move.referenceType === "retail_pos_sale")) {
    const id = positiveId(row.referenceId);
    const group = bySale.get(id) ?? [];
    group.push(row);
    bySale.set(id, group);
  }
  const verified = new Set<number>();
  for (const [saleId, rows] of bySale) {
    const [sale] = await tx.select().from(retailPosSales)
      .where(and(eq(retailPosSales.companyId, companyId), eq(retailPosSales.id, saleId)));
    check(sale && sale.status === "canceled" && sale.canceledAt,
      "the item has a POS sale that has not been fully canceled");
    const [returned] = await tx.select({ id: retailPosReturns.id }).from(retailPosReturns)
      .where(and(eq(retailPosReturns.companyId, companyId), eq(retailPosReturns.saleId, saleId))).limit(1);
    const items = await tx.select().from(retailPosSaleItems)
      .where(and(eq(retailPosSaleItems.companyId, companyId), eq(retailPosSaleItems.saleId, saleId)));
    check(!returned && items.length > 0 && items.every(item => toMoney(item.returnedQuantity).isZero()),
      "returned or partially reversed POS sales need a dedicated correction");
    const affected = items.filter(item => item.variantId === variantId);
    check(affected.length > 0 && rows.length === affected.length * 2,
      "POS sale and restored stock movements are not a complete pair");
    const payments = await tx.select().from(retailPosPayments)
      .where(and(eq(retailPosPayments.companyId, companyId), eq(retailPosPayments.saleId, saleId)));
    verifyPayments(sale, payments);
    const mode = await verifyAccounting(tx, sale);
    const operations = mode === "canceled" ? await tx.select().from(retailStockOperations).where(and(
      eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.operationType, "cancellation"),
      eq(retailStockOperations.referenceId, String(saleId)))) : [];
    for (const item of affected) {
      const { out, restored } = verifiedStockPair(rows, item, sale, variantId, companyId);
      if (mode === "deleted") {
        check(restored.eventKey === "retail-voucher-delete:" + sale.accountingVoucherId + ":" + item.id &&
          restored.metadata.voucherId === sale.accountingVoucherId, "stock restoration is not linked to the retired POS voucher");
      } else {
        check(operations.some(op => restored.eventKey === "cancellation:" + op.id + ":" + item.id),
          "stock restoration is not linked to the POS cancellation");
      }
      verified.add(out.id);
      verified.add(restored.id);
    }
    check(rows.every(row => verified.has(row.id)), "unmatched POS stock movement");
  }
  return verified;
}

function matchesSaleScope(movement: Movement, locationId: Sale["locationId"], variantId: number, companyId: number) {
  return movement.locationId === locationId && movement.variantId === variantId && movement.companyId === companyId;
}
