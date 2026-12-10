import { and, eq, inArray, or } from "drizzle-orm";
import { accountingPostingRequests, intercompanyDestinationReceipts, ledgerAccounts, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal, sumMoney } from "../../lib/money";
import { lockVoucherTx, liveReversalOfTx } from "../accounting/voucherCorrectionHelpers";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { normalizeLinkedLocalCharges } from "./receipt/linkedReceiptLocalCharges";

type Receipt = typeof intercompanyDestinationReceipts.$inferSelect;
type Entry = typeof voucherEntries.$inferSelect;
const decimal = (v: string | null) => new MoneyDecimal(v ?? "0");
const expenseCodes = { duties: "DUTIES", transport: "TRANSPORT", additional: "ADDITIONAL_CHARGES" } as const;

function exactLedgerLine(entry: Entry, companyId: number) {
  const debit = decimal(entry.debitAmount), credit = decimal(entry.creditAmount);
  if (entry.companyId !== companyId || !entry.ledgerAccountId ||
      entry.bankAccountId != null || entry.supplierId != null || entry.customerId != null ||
      entry.employeeId != null || entry.factorySupplierId != null || entry.fixedAssetId != null ||
      entry.transactionCurrency !== "USD" || entry.rateConvention !== "IDENTITY" ||
      !decimal(entry.historicalExchangeRate).eq(1) ||
      !decimal(entry.transactionDebitAmount).eq(debit) || !decimal(entry.transactionCreditAmount).eq(credit) ||
      !decimal(entry.baseDebitAmount).eq(debit) || !decimal(entry.baseCreditAmount).eq(credit) ||
      debit.lt(0) || credit.lt(0) || debit.gt(0) === credit.gt(0)) {
    throw new Error("Receipt voucher contains inconsistent ledger or currency evidence");
  }
  return { companyId, ledgerAccountId: entry.ledgerAccountId, debit: debit.toFixed(2), credit: credit.toFixed(2) };
}

async function verifiedJournalTx(tx: DbTransaction, r: Receipt, voucherId: number, sourceType: string, amount: string) {
  const companyId = r.destinationCompanyId;
  await assertTransactionCompanyScope(tx, companyId);
  const voucher = await lockVoucherTx(tx, voucherId, companyId);
  const [marker] = await tx.select().from(accountingPostingRequests).where(and(
    eq(accountingPostingRequests.companyId, companyId), eq(accountingPostingRequests.voucherId, voucherId),
    eq(accountingPostingRequests.sourceType, sourceType),
    or(and(eq(accountingPostingRequests.sourceId,String(r.tradeId)),eq(accountingPostingRequests.idempotencyKey,sourceType+":"+r.tradeId)),
       and(eq(accountingPostingRequests.sourceId,r.tradeId+":"+r.requestKey),eq(accountingPostingRequests.idempotencyKey,sourceType+":"+r.tradeId+":"+r.requestKey))),
  )).limit(1);
  if (!marker || voucher.deletedAt || voucher.optional || !voucher.postedByEngine ||
      voucher.sourceModule !== "INTERCOMPANY_CONTAINER" || voucher.voucherType !== "Journal" ||
      voucher.voucherDate !== r.postingDate || (voucher.effectiveDate && voucher.effectiveDate !== r.postingDate) ||
      voucher.currency !== "USD" || voucher.reversalOfVoucherId !== null ||
      !decimal(voucher.totalAmount).eq(amount) || await liveReversalOfTx(tx, companyId, voucherId) !== null)
    throw new Error("Original receipt journal identity is missing, reversed or changed");
  const entries = await tx.select().from(voucherEntries).where(and(
    eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucherId),
  )).for("update");
  const lines = entries.map(entry => exactLedgerLine(entry, companyId));
  if (!lines.length || !sumMoney(lines.map(line => line.debit)).eq(amount) ||
      !sumMoney(lines.map(line => line.credit)).eq(amount))
    throw new Error("Receipt journal does not balance to its original recorded cost");
  return { id: voucherId, companyId, active: true, verifiedSourceAndOpposingAccounts: true, hasLaterCorrection: false, lines };
}

/** Match receipt and local charge journals to the original, immutable account
 * targets. Return exact original ledger rows for a future compensation. */
export async function verifyLinkedReceiptJournalsTx(tx: DbTransaction, receipt: Receipt, localCharges: unknown) {
  const r = receipt, charges = normalizeLinkedLocalCharges(localCharges);
  const companyId = r.destinationCompanyId;
  let base = null;
  if (r.accountingBasis === "git") {
    if (!r.receiptVoucherId || r.inventoryAccountId === r.gitAccountId) throw new Error("Original inventory/GIT journal is missing");
    base = await verifiedJournalTx(tx, r, r.receiptVoucherId, "ic-phase5-destination-receipt", r.landedCost);
    if (base.lines.length !== 2 ||
        !base.lines.some(l => l.ledgerAccountId === r.inventoryAccountId && decimal(l.debit).eq(r.landedCost)) ||
        !base.lines.some(l => l.ledgerAccountId === r.gitAccountId && decimal(l.credit).eq(r.landedCost)))
      throw new Error("Original receipt inventory/GIT legs do not reconcile");
  } else if (r.accountingBasis !== "historical-periodic" || r.receiptVoucherId !== null) {
    throw new Error("Unverified historical receipt accounting basis");
  }
  if (!sumMoney(charges.map(c => c.amount)).eq(r.localChargeTotal)) throw new Error("Local charge receipt evidence does not reconcile");
  if (!charges.length) {
    if (r.localChargeVoucherId !== null) throw new Error("Unexpected local charge voucher");
    return { receiptJournal: base, localJournal: null };
  }
  if (!r.localChargeVoucherId || r.localChargeVoucherId === r.receiptVoucherId) throw new Error("Local charge voucher identity is missing");
  const local = await verifiedJournalTx(tx, r, r.localChargeVoucherId, "ic-linked-local-offload-charges", r.localChargeTotal);
  const ids = [...new Set(local.lines.map(l => l.ledgerAccountId))];
  const accounts = await tx.select().from(ledgerAccounts).where(and(
    eq(ledgerAccounts.companyId, companyId), inArray(ledgerAccounts.id, ids),
  )).for("update");
  if (accounts.length !== ids.length) throw new Error("Local charge accounts no longer belong to the receipt company");
  const byId = new Map(accounts.map(a => [a.id, a]));
  const actual = local.lines.map(l => l.debit === "0.00" ?
    "credit:" + l.ledgerAccountId + ":" + l.credit :
    "debit:" + (r.accountingBasis === "git" ? String(l.ledgerAccountId) : byId.get(l.ledgerAccountId)?.code) + ":" + l.debit).sort();
  const expected = charges.flatMap(c => [
    "credit:" + c.creditAccountId + ":" + c.amount,
    "debit:" + (r.accountingBasis === "git" ? String(r.inventoryAccountId) : expenseCodes[c.kind]) + ":" + c.amount,
  ]).sort();
  if (actual.length !== expected.length || actual.some((line, i) => line !== expected[i]))
    throw new Error("Original local charge journal differs from the reviewed receipt charges");
  return { receiptJournal: base, localJournal: local };
}
