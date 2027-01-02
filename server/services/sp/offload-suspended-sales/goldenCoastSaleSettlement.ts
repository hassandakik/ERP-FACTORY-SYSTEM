/**
 * The cash settlement of a Golden Coast till sale, for a sale that is made
 * optional and later posted again.
 *
 * A cash sale at a Golden Coast till also posts up to three settlement
 * vouchers: the supplier payable reclassification and the cash transfer in
 * Golden Coast, and the cash receipt in the parent company. They belong to the
 * posted sale, so they are retired when it becomes optional and the same
 * settlement is posted again when the sale counts again.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { companySettings, voucherEntries, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { firstRow } from "../../../lib/queryResult";
import { toMoney } from "../../../lib/money";
import { isSaleChangeRefusal } from "../../containers/offload-suspended-sales/offloadSaleRefusal";
import { postGoldenCoastPosAccountingTx, retireGoldenCoastPosAccountingTx } from "../../pos/goldenCoastPosAccounting";
import { TransactionCompanyScopeError } from "../../security/transactionCompanyScope";

/**
 * True when that one sale is left as it is and the container's own work carries
 * on: the books refused the change, or this request may not write in the parent
 * company that holds half of the sale's settlement.
 */
export function isHeldSaleRefusal(error: unknown): boolean {
  return isSaleChangeRefusal(error) || error instanceof TransactionCompanyScopeError;
}

/** What the settlement of one sale is posted from; the revision and actor are the caller's. */
export type SaleSettlement = Omit<Parameters<typeof postGoldenCoastPosAccountingTx>[0], "tx" | "revision" | "actor">;

/**
 * True when the month of the day is closed by a finalized profit split. Its
 * profit is settled, so a sale of that month neither leaves nor joins it.
 */
export async function saleMonthFinalizedTx(tx: DbTransaction, companyId: number, saleDate: string): Promise<boolean> {
  const finalized = firstRow(
    await tx.execute(sql`
      SELECT 1 AS finalized
      FROM sp_profit_splits
      WHERE company_id = ${companyId}
        AND period_month = ${saleDate.slice(0, 7)}
        AND finalized_at IS NOT NULL
      LIMIT 1
    `)
  );
  return Boolean(finalized);
}

/**
 * Retires the sale's settlement vouchers in both companies. Returns what the
 * settlement had moved to the supplier payable (zero when it moved nothing
 * there), or null when the sale had no settlement to retire.
 */
export async function retireSaleSettlementTx(
  tx: DbTransaction,
  companyId: number,
  clientSaleId: string | null
): Promise<string | null> {
  const saleId = String(clientSaleId ?? "").trim();
  if (!saleId) return null;
  const { retiredVoucherIds } = await retireGoldenCoastPosAccountingTx({ tx, companyId, clientSaleId: saleId });
  if (retiredVoucherIds.length === 0) return null;
  const retired = await tx
    .select({ voucherNumber: vouchers.voucherNumber, totalAmount: vouchers.totalAmount })
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), inArray(vouchers.id, retiredVoucherIds)));
  const payable = retired.find((voucher) => voucher.voucherNumber.endsWith("-PAYABLE"));
  return toMoney(payable?.totalAmount).toFixed(2);
}

/**
 * The settlement of a held sale as it was when retired: the cash or bank
 * account the sale was paid into and its amount, from the sale's own payment
 * line, and the supplier payable amount kept at the time. Null when the sale no
 * longer has what a settlement needs (no payment line, no till sale identity,
 * no supplier payable account in the company's setup).
 */
export async function loadSaleSettlementTx(
  tx: DbTransaction,
  sale: { companyId: number; voucherId: number; payableUsd: string }
): Promise<SaleSettlement | null> {
  const { companyId, voucherId } = sale;
  const [voucher] = await tx.select().from(vouchers).where(eq(vouchers.id, voucherId));
  const [settings] = await tx
    .select({ payableAccountId: companySettings.spPosPayableAccountId })
    .from(companySettings)
    .where(eq(companySettings.companyId, companyId));
  const lines = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucherId));
  const payment = lines.find((line) => toMoney(line.debitAmount).gt(0));
  const paymentAccountId = payment?.bankAccountId ?? payment?.ledgerAccountId;
  const clientSaleId = String(voucher?.clientSaleId ?? "").trim();
  const payableAccountId = settings?.payableAccountId;
  if (!voucher || voucher.locationId == null || !clientSaleId || !payment || !paymentAccountId || !payableAccountId) {
    return null;
  }
  return {
    companyId,
    locationId: voucher.locationId,
    clientSaleId,
    saleDate: String(voucher.voucherDate),
    amountUsd: toMoney(payment.debitAmount).toNumber(),
    paymentAccountType: payment.bankAccountId ? "bank" : "cash",
    paymentAccountId,
    supplierPayableAccountId: payableAccountId,
    payableAmountUsd: toMoney(sale.payableUsd).toNumber(),
  };
}
