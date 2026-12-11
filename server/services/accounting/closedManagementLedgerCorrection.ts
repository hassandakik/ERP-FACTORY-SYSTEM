import { and, eq, sql } from "drizzle-orm";
import { companies, ledgerAccounts, vouchers, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { readVoucherAuditState } from "../../routes/helpers/voucherAuditTrail";
import { writeAuditEvent } from "../audit";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import {
  assertVoucherEditableTx,
  companyClosedThroughTx,
  VoucherCorrectionError,
  VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD,
} from "./voucherCorrection";
import { dateOnly, liveReversalOfTx } from "./voucherCorrectionHelpers";
import { companyBusinessDate } from "./companyBusinessDate";
import { isStockVoucherTx, assertExactReversalAllowedTx, buildExactVoucherReversal } from "./voucherReversal";
import { postBalancedVoucherTx } from "./centralPostingEngine";
import { ledgerExactMirrorLine } from "./voucher/voucherCorrectionLedgerMirror";
import { createDatabasePostingDependencies } from "./database-posting-dependencies/databasePostingDependencies";
import { postErpEntriesTx } from "./erp-voucher-posting/erpVoucherPosting";
import { applyEmployeeBalanceDeltasTx } from "./employeeBalancePosting";
import type { VoucherEntryInsertFields, VoucherInsertFields } from "./account/accountingTypes";

export const MANAGEMENT_LEDGER_REVERSAL = "ERP_MANAGEMENT_REVERSAL";
const MANUAL_TYPES = new Set([
  "manual-journal",
  "manual-journal-legacy",
  "payment-receipt",
  "payment-receipt-legacy",
  "management-ledger-replacement",
]);
const deps = createDatabasePostingDependencies();
const refuse = (message: string): never => {
  throw new VoucherCorrectionError(409, "MANAGEMENT_CORRECTION_REVIEW_REQUIRED", message);
};
const isClosed = (v: { voucherDate: unknown; effectiveDate: unknown }, through: string | null) =>
  Boolean(through && [v.voucherDate, v.effectiveDate].map(dateOnly).some((d) => d != null && d <= through));
/** Only ordinary, provably manual postings are eligible. Linked documents
 * must use their dedicated source lifecycle instead of a GL-only correction. */
async function assertStandalone(tx: DbTransaction, companyId: number, voucherId: number) {
  const r = await tx.execute(sql`
    SELECT source_type FROM accounting_posting_requests WHERE company_id=${companyId} AND voucher_id=${voucherId}
  `);
  if (!r.rows.length || r.rows.some((r) => !MANUAL_TYPES.has(String(r.source_type))))
    refuse("The original posting is not a verified standalone manual voucher. Correct its source document instead.");
  const links = await tx.execute(sql`
    SELECT EXISTS(SELECT 1 FROM purchase_orders WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM property_payments WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM property_monthly_ledger WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM accounting_rental_expense_links WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM employee_bonuses WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM salary_advances WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM factory_worker_advances WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM customer_order_charges WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM inter_company_transfers WHERE from_voucher_id=${voucherId} OR to_voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM intercompany_payment_requests WHERE from_voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM intercompany_receipt_local_charge_vouchers WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM factory_offload_additional_charges WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM properties_cutover_voucher_history WHERE voucher_id=${voucherId})
      OR EXISTS(SELECT 1 FROM accounting_fx_realizations WHERE voucher_id=${voucherId})
      AS linked
  `);
  if (links.rows[0]?.linked || (await isStockVoucherTx(tx, companyId, voucherId)))
    refuse(
      "This voucher has linked stock, payroll, rental, intercompany or other source records; use the corresponding correction workflow."
    );
}
type CorrectionEntry = Pick<
  VoucherEntryInsertFields,
  "transactionCurrency" | "fixedAssetId" | "factorySupplierId" | "ledgerAccountId" | "historicalExchangeRate"
>;
const rateKey = (value: unknown) =>
  value == null || value === "" ? null : new MoneyDecimal(String(value)).toDecimalPlaces(10).toFixed(10);
/** Foreign-currency corrections keep the original transaction currency and
 * its original historical rate: the change is a transaction correction, not
 * an FX gain or loss, and today's rate is never applied to history. */
function assertTargetCurrency(e: CorrectionEntry, fx: { currency: string; rate: string | null }) {
  const currency = e.transactionCurrency ?? "USD";
  if (currency !== "USD" && currency !== fx.currency)
    refuse("A correction cannot introduce another transaction currency.");
  if (currency !== "USD" && (fx.rate == null || rateKey(e.historicalExchangeRate) !== fx.rate))
    refuse(
      "A historical foreign-currency correction must use the original exchange rate. Record a rate difference as an FX revaluation, not as a transaction correction."
    );
}
async function assertTargetAccount(tx: DbTransaction, companyId: number, ledgerAccountId: number) {
  const [account] = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.id, ledgerAccountId)));
  if (
    !account ||
    /inventory|stock|goods.in.transit|loan|intercompany|advance|clearing/i.test(
      [account.code, account.name, account.subType].join(" ")
    )
  )
    refuse("A restricted control or allocation account requires its source workflow.");
}
async function assertTargets(
  tx: DbTransaction,
  companyId: number,
  entries: readonly CorrectionEntry[],
  fx: { currency: string; rate: string | null }
) {
  for (const e of entries) {
    assertTargetCurrency(e, fx);
    if (e.fixedAssetId != null || e.factorySupplierId != null)
      refuse("Fixed-asset and factory-linked corrections require source-specific review.");
    if (e.ledgerAccountId != null) await assertTargetAccount(tx, companyId, e.ledgerAccountId);
  }
}
type OriginalVoucher = typeof vouchers.$inferSelect;
type CorrectionActor = { userId: string; username: string };
type ProposedCorrection = { voucher: VoucherInsertFields; entries: VoucherEntryInsertFields[] };
type ClosedLedgerCorrectionInput = {
  companyId: number;
  voucherId: number;
  role: string;
  actor: CorrectionActor;
  proposed: ProposedCorrection;
  versionCheck?: { expectedVersion: string | undefined; route: string };
};
async function lockOriginalVoucher(tx: DbTransaction, companyId: number, voucherId: number) {
  await assertTransactionCompanyScope(tx, companyId);
  await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(74122,${companyId})`);
  const [original] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
    .for("update");
  const through = await companyClosedThroughTx(tx, companyId);
  return { original: original as OriginalVoucher | undefined, through };
}
function isEligibleOriginal(original: OriginalVoucher) {
  return (
    !original.optional &&
    !original.deletedAt &&
    original.reversalOfVoucherId == null &&
    ["Journal", "Payment", "Receipt"].includes(original.voucherType) &&
    !voucherMutationBlockReason(original)
  );
}
function isEligibleProposal(proposed: ProposedCorrection, original: OriginalVoucher) {
  return (
    proposed.voucher.voucherType === original.voucherType &&
    !proposed.voucher.optional &&
    (proposed.voucher.currency ?? "USD") === (original.currency ?? "USD")
  );
}
async function assertCorrectionEligible(
  tx: DbTransaction,
  input: ClosedLedgerCorrectionInput,
  original: OriginalVoucher
) {
  if (!["Admin", "Owner", "Developer"].includes(input.role) || !input.actor.userId)
    throw new VoucherCorrectionError(
      403,
      "MANAGEMENT_CORRECTION_FORBIDDEN",
      "Only administrators can correct locked vouchers."
    );
  const [company] = await tx
    .select({ type: companies.companyType, currency: companies.baseCurrency })
    .from(companies)
    .where(eq(companies.id, input.companyId));
  const usdErp = company?.type === "erp" && company.currency === "USD";
  if (!usdErp || !isEligibleOriginal(original) || !isEligibleProposal(input.proposed, original))
    refuse(
      "Only posted standalone ERP journals, payments and receipts in their original currency can use this correction."
    );
  const proposed = input.proposed.voucher;
  if (
    proposed.voucherDate !== dateOnly(original.voucherDate) ||
    (proposed.effectiveDate != null && dateOnly(proposed.effectiveDate) !== dateOnly(original.effectiveDate))
  )
    refuse("Historical dates cannot be rewritten. Keep the original date when editing.");
}
async function assertStillLockedAndUncorrected(tx: DbTransaction, input: ClosedLedgerCorrectionInput) {
  const { companyId, voucherId } = input;
  try {
    await assertVoucherEditableTx(tx, voucherId, { companyId, versionCheck: input.versionCheck });
    refuse("Voucher is no longer locked.");
  } catch (error) {
    if (!(error instanceof VoucherCorrectionError) || error.code !== VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD) throw error;
  }
  if ((await liveReversalOfTx(tx, companyId, voucherId)) != null) {
    const existing = await tx.execute(
      sql`SELECT voucher_id FROM accounting_posting_requests WHERE company_id=${companyId} AND source_type='management-ledger-replacement' AND source_id=${String(voucherId)}`
    );
    throw new VoucherCorrectionError(
      409,
      "MANAGEMENT_CORRECTION_ALREADY_POSTED",
      "This voucher was already corrected. Edit its replacement instead.",
      { replacementVoucherId: existing.rows[0]?.voucher_id }
    );
  }
}
async function readOriginalEntriesAndFx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number,
  originalCurrency: string
) {
  const oldEntries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucherId)));
  const originalRates = [
    ...new Set(
      oldEntries.filter((e) => (e.transactionCurrency ?? "USD") !== "USD").map((e) => rateKey(e.historicalExchangeRate))
    ),
  ];
  if (originalCurrency !== "USD" && (originalRates.length !== 1 || originalRates[0] == null))
    refuse("The original foreign-currency voucher has no single recorded historical rate.");
  const fx = { currency: originalCurrency, rate: originalCurrency === "USD" ? null : originalRates[0] };
  return { oldEntries, fx };
}
async function openCorrectionDate(tx: DbTransaction, companyId: number, through: string | null) {
  const date = await companyBusinessDate(companyId, tx);
  if (!through || date <= through) refuse("There is no current open accounting date.");
  await tx.execute(sql`SELECT erp_assert_accounting_date_open(${companyId},${date}::date)`);
  return date;
}
async function postManagementReversal(
  tx: DbTransaction,
  p: {
    companyId: number;
    voucherId: number;
    actor: CorrectionActor;
    original: OriginalVoucher;
    oldEntries: (typeof voucherEntries.$inferSelect)[];
    date: string;
  }
) {
  const { companyId, voucherId, actor, original, oldEntries, date } = p;
  const mirror = buildExactVoucherReversal({
    companyId,
    originalVoucherId: voucherId,
    original: { voucher: original, entries: oldEntries },
    reversalVoucherNumber: "allocated-by-engine",
    reversalDate: date,
  });
  const reversalEntries = mirror.entries.map(ledgerExactMirrorLine);
  const reversal = await postBalancedVoucherTx(
    tx,
    {
      voucher: {
        ...mirror.voucher,
        voucherNumber: undefined,
        voucherType: "Journal",
        sourceModule: MANAGEMENT_LEDGER_REVERSAL,
        totalAmount: reversalEntries.reduce((s, l) => s.plus(l.debitAmount ?? 0), toMoney(0)).toFixed(),
        reversalOfVoucherId: voucherId,
      },
      entries: reversalEntries,
      source: {
        sourceType: "management-ledger-reversal",
        sourceId: String(voucherId),
        idempotencyKey: "management-ledger-reversal:" + companyId + ":" + voucherId,
      },
      actor: { ...actor, reason: "Closed-period manual voucher correction" },
    },
    deps
  );
  if (reversal.replayed) refuse("The reversal already exists. Refresh the document.");
  return reversal;
}
async function postManagementReplacement(
  tx: DbTransaction,
  p: { input: ClosedLedgerCorrectionInput; original: OriginalVoucher; originalCurrency: string; date: string }
) {
  const { input, original, originalCurrency, date } = p;
  const replacement = await postErpEntriesTx(tx, {
    companyId: input.companyId,
    voucherType: original.voucherType,
    voucherDate: date,
    effectiveDate: date,
    currency: originalCurrency,
    exchangeRate: originalCurrency === "USD" ? null : original.exchangeRate,
    description: input.proposed.voucher.description ?? null,
    locationId: original.locationId,
    entries: input.proposed.entries,
    source: { type: "management-ledger-replacement", id: input.voucherId },
    actor: { ...input.actor, reason: "Replacement for " + original.voucherNumber },
  });
  if (replacement.replayed) refuse("The replacement already exists. Refresh the document.");
  return replacement;
}
async function applyCorrectionBalances(
  tx: DbTransaction,
  companyId: number,
  postings: readonly { entries: Parameters<typeof applyEmployeeBalanceDeltasTx>[0]["entries"] }[]
) {
  for (const posting of postings)
    await applyEmployeeBalanceDeltasTx({
      tx,
      companyId,
      entries: posting.entries,
      direction: "apply",
      missingEmployeeBehavior: "throw",
    });
}
async function auditClosedLedgerCorrection(
  tx: DbTransaction,
  p: {
    input: ClosedLedgerCorrectionInput;
    original: OriginalVoucher;
    before: Awaited<ReturnType<typeof readVoucherAuditState>>;
    reversalVoucherId: number;
    replacementVoucherId: number;
    date: string;
  }
) {
  const { input, original, before, reversalVoucherId, replacementVoucherId, date } = p;
  await writeAuditEvent(
    {
      companyId: input.companyId,
      ...input.actor,
      action: "adjust",
      tableName: "vouchers",
      recordId: input.voucherId,
      recordIdentifier: original.voucherNumber,
      reason: "Closed-period ledger correction",
      changes: {
        historical: { old: before, new: before },
        correction: { new: { reversalVoucherId, replacementVoucherId, date } },
      },
    },
    tx
  );
}
/** A historical manual payment/expense/journal edit is a current-date
 * reversal + replacement, committed together, never an in-place change. */
export async function correctClosedManagementLedgerTx(tx: DbTransaction, input: ClosedLedgerCorrectionInput) {
  const { companyId, voucherId, proposed, actor } = input;
  const { original, through } = await lockOriginalVoucher(tx, companyId, voucherId);
  if (!original || !isClosed(original, through)) return null;
  // A correction is posted only for an edit pinned to the version the editor
  // loaded. Without one, the ordinary edit path refuses the closed voucher
  // (VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD, with its reverse route).
  if (!input.versionCheck?.expectedVersion) return null;
  await assertCorrectionEligible(tx, input, original);
  const originalCurrency = original.currency ?? "USD";
  await assertStillLockedAndUncorrected(tx, input);
  if (/^(DUTY|OFFICE|TRANS|XFER|CHG)-/.test(original.voucherNumber))
    refuse("Use the offload detail cost correction so current inventory and sold cost are allocated together.");
  await assertStandalone(tx, companyId, voucherId);
  const { oldEntries, fx } = await readOriginalEntriesAndFx(tx, companyId, voucherId, originalCurrency);
  await assertTargets(tx, companyId, oldEntries, fx);
  await assertTargets(tx, companyId, proposed.entries, fx);
  await assertExactReversalAllowedTx(tx, companyId, voucherId);
  const date = await openCorrectionDate(tx, companyId, through);
  const before = await readVoucherAuditState(tx, voucherId);
  const reversal = await postManagementReversal(tx, { companyId, voucherId, actor, original, oldEntries, date });
  const replacement = await postManagementReplacement(tx, { input, original, originalCurrency, date });
  await applyCorrectionBalances(tx, companyId, [reversal, replacement]);
  await auditClosedLedgerCorrection(tx, {
    input,
    original,
    before,
    reversalVoucherId: reversal.voucher.id,
    replacementVoucherId: replacement.voucher.id,
    date,
  });
  return {
    ...replacement,
    originalVoucherId: voucherId,
    reversalVoucherId: reversal.voucher.id,
    closedPeriodCorrection: true,
    correctionDate: date,
  };
}
