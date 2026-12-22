import { and, eq, sql } from "drizzle-orm";
import { accountingPostingRequests, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { assertVoucherEditableTx } from "../../accounting/voucherCorrection";
import { retireVouchersTx } from "../../accounting/voucher-retirement/voucherRetirement";
import type { RetailTransferActor } from "./retailTransferDocuments";

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new HttpError(409, message);
}

/** Verify that the original transfer and its revisions plus the just-written
 * stock reversal sum to zero on each accounting account and native currency.
 * Only then retire all of those journals together. No new live journal is
 * left for an operation that has been fully undone. */
export async function retireFullyOffsetTransferJournalsTx(
  tx: DbTransaction,
  input: { companyId: number; operationId: number; revision: number;
    reversalVoucherId: number | null; actor: RetailTransferActor }
): Promise<void> {
  const { companyId, operationId, revision, actor } = input;
  const source = String(operationId);
  const pattern = "^" + source + "-revision-[1-9][0-9]*$";
  const postings = await tx.select({ marker: accountingPostingRequests, voucher: vouchers })
    .from(accountingPostingRequests)
    .innerJoin(vouchers, and(eq(vouchers.id, accountingPostingRequests.voucherId), eq(vouchers.companyId, companyId)))
    .where(and(eq(accountingPostingRequests.companyId, companyId),
      eq(accountingPostingRequests.sourceType, "retail-stock-transfer"),
      sql`(${accountingPostingRequests.sourceId} IN (${source}, ${"dispatch-" + source}, ${"receive-" + source})
        OR ${accountingPostingRequests.sourceId} ~ ${pattern})`));
  const reversalSource = source + "-revision-" + revision;
  const reversal = postings.find(row => row.marker.sourceId === reversalSource);
  check((reversal?.voucher.id ?? null) === input.reversalVoucherId, "Transfer reversal posting identity could not be verified");
  if (!postings.length) return;

  check(new Set(postings.map(row => row.voucher.id)).size === postings.length &&
    new Set(postings.map(row => row.marker.sourceId)).size === postings.length,
    "Duplicate accounting postings exist for this transfer");
  for (const { marker, voucher } of postings) {
    validateOriginalTransferJournal(voucher, marker);
    const match = /-revision-([0-9]+)$/.exec(marker.sourceId);
    check(!match || Number(match[1]) <= revision, "Unexpected transfer revision posting");
  }
  const voucherIds = postings.map(row => row.voucher.id).sort((a, b) => a - b);
  const net = new Map<string, ReturnType<typeof toMoney>>();
  const add = (key: string, amount: ReturnType<typeof toMoney>) =>
    net.set(key, (net.get(key) ?? new MoneyDecimal(0)).plus(amount));
  for (const voucherId of voucherIds) {
    const { before } = await assertVoucherEditableTx(tx, voucherId, { companyId, purpose: "delete" });
    check(before.entries.length > 0, "Linked transfer journal has no accounting entries");
    for (const entry of before.entries) {
      check(entry.ledgerAccountId != null && !entry.bankAccountId && !entry.supplierId &&
        !entry.factorySupplierId && !entry.customerId && !entry.employeeId && !entry.fixedAssetId,
        "Linked transfer journal contains a non-inventory account target");
      const key = String(entry.ledgerAccountId);
      add("book:" + key, toMoney(entry.debitAmount).minus(toMoney(entry.creditAmount)));
      add("base:" + key, toMoney(entry.baseDebitAmount ?? entry.debitAmount).minus(toMoney(entry.baseCreditAmount ?? entry.creditAmount)));
      const currency = entry.transactionCurrency ?? "USD";
      add("native:" + currency + ":" + key,
        toMoney(entry.transactionDebitAmount ?? entry.debitAmount).minus(toMoney(entry.transactionCreditAmount ?? entry.creditAmount)));
    }
  }
  check([...net.values()].every(value => value.isZero()),
    "The original transfer value cannot be exactly reversed at the current stock cost; correct dependent stock activity first");
  const retired = await retireVouchersTx(tx, {
    companyId, voucherIds, reason: "Retail stock transfer deleted after full accounting reversal",
    actor: { userId: actor.userId, username: actor.username ?? actor.userId },
    metadata: { retailTransferId: operationId, revision, reversalVoucherId: input.reversalVoucherId },
  });
  check(retired.length === voucherIds.length, "Not every linked transfer journal could be retired");
}

function validateOriginalTransferJournal(
  voucher: typeof vouchers.$inferSelect,
  marker: typeof accountingPostingRequests.$inferSelect
) {
  check(voucher.postedByEngine && voucher.sourceModule === "Retail" && voucher.voucherType === "Journal" &&
    !voucher.optional && !voucher.deletedAt && !voucher.reversalOfVoucherId &&
    marker.idempotencyKey === "retail-stock-transfer:" + marker.sourceId &&
    voucher.voucherNumber === "RETAIL-STK-TRANSFER-" + marker.sourceId,
    "A linked transfer journal is not in its original live state");
}
