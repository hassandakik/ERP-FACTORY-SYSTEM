import Decimal from "decimal.js";
import { and, eq, isNull } from "drizzle-orm";
import { accountingPostingRequests, vouchers, type Voucher, type VoucherEntry } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { companyClosedThroughTx, dateOnly, liveReversalOfTx } from "../../accounting/voucherCorrectionHelpers";
import { postBalancedVoucherTx } from "../../accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../../accounting/database-posting-dependencies/databasePostingDependencies";
import { normalizeVoucherEntryAmounts } from "../../accounting/currencyAmounts";
import { retireVouchersTx } from "../../accounting/voucher-retirement/voucherRetirement";

const postingDependencies = createDatabasePostingDependencies();
const money = (value: unknown) => new Decimal(String(value ?? 0));
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error("Original Retail purchase correction refused: " + message);
}

export interface ZeroValuePurchasePosting {
  retiredVoucherId: number;
  previousNativeTotal: string;
  previousBaseTotal: string;
}

export function readZeroValuePurchasePosting(data: Record<string, unknown>): ZeroValuePurchasePosting | null {
  if (data.zeroValuePosting == null) return null;
  const state = data.zeroValuePosting as Partial<ZeroValuePurchasePosting>;
  check(typeof state === "object" && Number.isSafeInteger(state.retiredVoucherId) &&
    Number(state.retiredVoucherId) > 0 && state.retiredVoucherId === Number(data.voucherId) &&
    typeof state.previousNativeTotal === "string" && typeof state.previousBaseTotal === "string" &&
    money(state.previousNativeTotal).isFinite() && money(state.previousNativeTotal).gt(0) &&
    money(state.previousBaseTotal).isFinite() && money(state.previousBaseTotal).gte(0) &&
    money(data.purchaseTotal).isZero() && money(data.baseTotal).isZero(),
    "zero-value receipt accounting evidence is invalid");
  return state as ZeroValuePurchasePosting;
}

type Actor = { userId: string; username?: string | null };
function key(companyId: number, operationId: number) {
  return "retail-supplier-purchase:" + companyId + ":" + operationId;
}

/** The source operation still owns its original receipt, but no live ledger
 * posting is needed when the entire invoice is worth zero. Validate the exact
 * historical posting and released posting identity before allowing repricing.
 * Never restore an arbitrary deleted voucher or weaken the general ledger guard. */
export async function loadZeroValuePurchaseVoucherTx(
  tx: DbTransaction, companyId: number, operationId: number, state: ZeroValuePurchasePosting
): Promise<Voucher> {
  const [original] = await tx.select().from(vouchers).where(and(
    eq(vouchers.companyId, companyId), eq(vouchers.id, state.retiredVoucherId))).for("update");
  const number = "RETAIL-SUP-" + operationId;
  check(original && original.deletedAt && original.postedByEngine && !original.optional &&
    !original.reversalOfVoucherId && original.sourceModule === "Retail" && original.voucherType === "Journal" &&
    original.voucherNumber === number + "~DEL" + original.id && original.originalVoucherNumber === number,
    "zero-value receipt has no verified retired purchase posting");
  const markers = await tx.select({ marker: accountingPostingRequests, voucher: vouchers })
    .from(accountingPostingRequests)
    .innerJoin(vouchers, and(eq(vouchers.companyId, companyId), eq(vouchers.id, accountingPostingRequests.voucherId)))
    .where(and(eq(accountingPostingRequests.companyId, companyId),
      eq(accountingPostingRequests.sourceType, "retail-supplier-purchase"),
      eq(accountingPostingRequests.sourceId, String(operationId))));
  check(markers.filter(row => row.voucher.id === original.id &&
    row.marker.idempotencyKey === key(companyId, operationId) + "#retired:" + original.id).length === 1 &&
    markers.every(row => row.voucher.deletedAt), "zero-value receipt posting identity is inconsistent");
  const [live] = await tx.select({ id: vouchers.id }).from(vouchers).where(and(
    eq(vouchers.companyId, companyId), eq(vouchers.voucherNumber, number), isNull(vouchers.deletedAt)));
  check(!live && !(await liveReversalOfTx(tx, companyId, original.id)),
    "a live posting or reversal already exists for this zero-value receipt");
  const closedThrough = await companyClosedThroughTx(tx, companyId);
  check(!closedThrough || [original.voucherDate, original.effectiveDate].map(dateOnly)
    .every(date => date === null || date > closedThrough), "the original supplier invoice is in a closed accounting period");
  return original;
}

export async function retireZeroValuePurchaseVoucherTx(
  tx: DbTransaction, companyId: number, operationId: number, originalId: number,
  oldNative: Decimal, oldBase: Decimal, actor: Actor
): Promise<ZeroValuePurchasePosting> {
  const retired = await retireVouchersTx(tx, {
    companyId, voucherIds: [originalId],
    reason: "Retail supplier receipt corrected to zero value; stock retained",
    actor: { userId: actor.userId, username: actor.username ?? actor.userId },
    metadata: { retailSupplierPurchaseOperationId: operationId, purchaseTotal: "0.000000", retainsStock: true },
  });
  check(retired.length === 1, "original purchase posting could not be retired");
  return { retiredVoucherId: originalId, previousNativeTotal: oldNative.toFixed(6), previousBaseTotal: oldBase.toFixed(6) };
}

/** Reprice the same source receipt and original voucher number through the
 * canonical posting engine. The retired generation remains in audit history. */
export async function repostZeroValuePurchaseTx(
  tx: DbTransaction, input: { companyId: number; operationId: number; original: Voucher;
    inventory: VoucherEntry; supplier: VoucherEntry; nativeTotal: Decimal; actor: Actor }
): Promise<number> {
  const { companyId, operationId, original, inventory, supplier, nativeTotal, actor } = input;
  const voucherDate = dateOnly(original.voucherDate);
  check(voucherDate && inventory.ledgerAccountId && supplier.supplierId &&
    nativeTotal.gt(0), "invalid zero-value receipt repricing evidence");
  const normalized = { transactionCurrency: original.currency ?? "USD", baseCurrency: "USD",
    historicalRate: String(original.exchangeRate) };
  const debit = normalizeVoucherEntryAmounts({ ...normalized,
    transactionDebitAmount: nativeTotal.toFixed(6), transactionCreditAmount: "0" });
  const credit = normalizeVoucherEntryAmounts({ ...normalized,
    transactionDebitAmount: "0", transactionCreditAmount: nativeTotal.toFixed(6) });
  const posted = await postBalancedVoucherTx(tx, {
    voucher: {
      companyId, locationId: original.locationId, voucherNumber: "RETAIL-SUP-" + operationId,
      voucherType: "Journal", voucherDate, effectiveDate: dateOnly(original.effectiveDate),
      totalAmount: debit.debitAmount, optional: false, currency: normalized.transactionCurrency,
      exchangeRate: normalized.historicalRate, sourceModule: "Retail", description: original.description,
    },
    entries: [
      { ledgerAccountId: inventory.ledgerAccountId, ...debit, narration: inventory.narration },
      { supplierId: supplier.supplierId, ...credit, narration: supplier.narration },
    ],
    source: { sourceType: "retail-supplier-purchase", sourceId: String(operationId),
      idempotencyKey: key(companyId, operationId) },
    actor: { userId: actor.userId, username: actor.username ?? null,
      reason: "Reprice original zero-value Retail supplier receipt" },
  }, postingDependencies);
  check(!posted.replayed && posted.voucher.id !== original.id, "zero-value receipt repricing was not posted");
  return posted.voucher.id;
}
