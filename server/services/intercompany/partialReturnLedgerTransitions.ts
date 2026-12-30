import { asc, inArray } from "drizzle-orm";
import { voucherEntries, vouchers, accountingPostingRequests } from "@shared/schema";
import { defined } from "@shared/defined";
import type { DbTransaction } from "../../db";
import { retiredVoucherNumber } from "../accounting/voucher-retirement/voucherRetirement";
import { cents } from "./payment-core/tradeRevisionMath";
import { toMoney } from "../../lib/money";
import type { Diagnostic } from "./partialReturnReplayQualification";
import { planPartialReturnLedgerAmendment } from "./partialReturnLedgerAmendmentPlan";

type Header = typeof vouchers.$inferSelect;
type Entry = typeof voucherEntries.$inferSelect;
type Evidence = Diagnostic["financial"]["ledger"][number];
function refuse(code: string): never {
  throw Error(code);
}
function exactAmount(value: string | null, expected: string | null) {
  if (value == null || expected == null || !toMoney(value).eq(expected)) refuse("AMENDMENT_LEDGER_CHANGED");
}
function assertHeaderIdentity(row: Header, evidence: Evidence) {
  if (
    row.companyId !== evidence.companyId ||
    row.voucherNumber !== evidence.voucherNumber ||
    row.voucherDate !== evidence.voucherDate ||
    row.voucherType !== evidence.type
  )
    refuse("AMENDMENT_LEDGER_HEADER_CHANGED_OR_UNSUPPORTED");
}
function assertHeader(row: Header, evidence: Evidence) {
  assertHeaderIdentity(row, evidence);
  if (
    (row.effectiveDate !== null && row.effectiveDate !== row.voucherDate) ||
    row.currency !== "USD" ||
    row.optional ||
    row.deletedAt ||
    row.reversalOfVoucherId !== null
  )
    refuse("AMENDMENT_LEDGER_HEADER_CHANGED_OR_UNSUPPORTED");
  exactAmount(row.totalAmount, evidence.total);
}
function assertEntryTargets(row: Entry, evidence: Evidence) {
  if (
    row.voucherId !== evidence.voucherId ||
    row.companyId !== evidence.companyId ||
    row.ledgerAccountId !== evidence.ledgerAccountId ||
    row.supplierId !== evidence.supplierId ||
    (row.ledgerAccountId === null) === (row.supplierId === null)
  )
    refuse("AMENDMENT_LEDGER_TARGET_OR_FX_UNSUPPORTED");
  if (
    [row.bankAccountId, row.customerId, row.employeeId, row.fixedAssetId, row.factorySupplierId].some(
      (value) => value !== null
    )
  )
    refuse("AMENDMENT_LEDGER_TARGET_OR_FX_UNSUPPORTED");
}
function assertEntry(row: Entry, evidence: Evidence) {
  assertEntryTargets(row, evidence);
  if (
    row.transactionCurrency !== "USD" ||
    row.rateConvention !== "IDENTITY" ||
    !toMoney(defined(row.historicalExchangeRate, "historical exchange rate")).eq("1.00")
  )
    refuse("AMENDMENT_LEDGER_TARGET_OR_FX_UNSUPPORTED");
  exactAmount(row.debitAmount, evidence.debit);
  exactAmount(row.creditAmount, evidence.credit);
  exactAmount(row.transactionDebitAmount, row.debitAmount);
  exactAmount(row.transactionCreditAmount, row.creditAmount);
  exactAmount(row.baseDebitAmount, row.debitAmount);
  exactAmount(row.baseCreditAmount, row.creditAmount);
}
function originalEntryAfter(before: Entry, amount: string): Entry {
  const debit = cents(defined(before.debitAmount, "debit")).gt(0) ? amount : "0.00";
  const credit = cents(defined(before.creditAmount, "credit")).gt(0) ? amount : "0.00";
  if ((debit === "0.00") === (credit === "0.00")) refuse("AMENDMENT_LEDGER_SIDE_UNSUPPORTED");
  return {
    ...before,
    debitAmount: debit,
    creditAmount: credit,
    transactionDebitAmount: cents(debit).toFixed(6),
    transactionCreditAmount: cents(credit).toFixed(6),
    baseDebitAmount: cents(debit).toFixed(6),
    baseCreditAmount: cents(credit).toFixed(6),
  };
}
function readEvidence(diagnostic: Diagnostic, header: Header, entries: Entry[]) {
  const rows = diagnostic.financial.ledger.filter((row) => row.voucherId === header.id);
  if (!rows.length || rows.length !== entries.length) refuse("AMENDMENT_LEDGER_MEMBERSHIP_CHANGED");
  assertHeader(header, rows[0]);
  for (const entry of entries) {
    const evidence = defined(
      rows.find((row) => row.id === entry.id),
      "reviewed entry"
    );
    assertEntry(entry, evidence);
  }
}
async function readAmendmentRows(tx: DbTransaction, ids: number[], lock: boolean) {
  const headersQuery = tx.select().from(vouchers).where(inArray(vouchers.id, ids)).orderBy(asc(vouchers.id));
  const entriesQuery = tx
    .select()
    .from(voucherEntries)
    .where(inArray(voucherEntries.voucherId, ids))
    .orderBy(asc(voucherEntries.id));
  const postingsQuery = tx
    .select()
    .from(accountingPostingRequests)
    .where(inArray(accountingPostingRequests.voucherId, ids))
    .orderBy(asc(accountingPostingRequests.id));
  const headers = lock ? await headersQuery.for("update") : await headersQuery;
  const entries = lock ? await entriesQuery.for("update") : await entriesQuery;
  const postings = lock ? await postingsQuery.for("update") : await postingsQuery;
  return { headers, entries, postings };
}

/** Locked exact before/after images, not a posting mechanism. All monetary
 * fields use original identity USD; unknown currencies or provenance stop. */
async function collectLedgerTransitionsTx(
  tx: DbTransaction,
  diagnostic: Diagnostic,
  options: { actorUserId: string; amendedAt: Date; lock: boolean }
) {
  const plan = planPartialReturnLedgerAmendment(diagnostic);
  const original = new Map(plan.originalVouchers.map((row) => [row.voucherId, row.targetAmount]));
  const ids = [...original.keys(), ...plan.supersedeVoucherIds].sort((a, b) => a - b);
  if (new Set(ids).size !== ids.length) refuse("AMENDMENT_LEDGER_DUPLICATE_VOUCHER");
  const { headers, entries, postings } = await readAmendmentRows(tx, ids, options.lock);
  if (headers.length !== ids.length) refuse("AMENDMENT_LEDGER_VOUCHER_CHANGED");
  return headers.map((before) => {
    const rows = entries.filter((row) => row.voucherId === before.id);
    readEvidence(diagnostic, before, rows);
    const amount = original.get(before.id);
    const after: Header =
      amount !== undefined
        ? { ...before, totalAmount: amount, updatedBy: options.actorUserId }
        : {
            ...before,
            deletedAt: options.amendedAt,
            deletedBy: options.actorUserId,
            voucherNumber: retiredVoucherNumber(before.voucherNumber, before.id),
            originalVoucherNumber: before.originalVoucherNumber ?? before.voucherNumber,
          };
    return {
      before,
      after,
      entries: rows.map((row) => ({
        before: row,
        after: amount !== undefined ? originalEntryAfter(row, amount) : row,
      })),
      // These historical identities must remain reserved; the amendment does
      // not post or permit replaying their original financial requests.
      postingRequests: postings.filter((row) => row.voucherId === before.id),
    };
  });
}

/** Apply always takes the same row locks before validating the complete ledger. */
export async function buildPartialReturnLedgerTransitionsTx(
  tx: DbTransaction,
  diagnostic: Diagnostic,
  actorUserId: string,
  amendedAt: Date
) {
  return collectLedgerTransitionsTx(tx, diagnostic, { actorUserId, amendedAt, lock: true });
}

/** Verify the exact same header, entry, currency and provenance guards without locking or writing. */
export async function checkPartialReturnLedgerReadinessTx(
  tx: DbTransaction,
  diagnostic: Diagnostic,
  actorUserId: string
): Promise<void> {
  await collectLedgerTransitionsTx(tx, diagnostic, { actorUserId, amendedAt: new Date(), lock: false });
}
