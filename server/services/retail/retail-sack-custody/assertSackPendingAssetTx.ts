/** Check the actual original pending receipt, not merely its saved voucher ID. */
import { and, eq, isNull } from "drizzle-orm";
import { accountingPostingRequests, ledgerAccounts, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { lockVoucherTx, liveReversalOfTx } from "../../accounting/voucherCorrectionHelpers";
import { RETAIL_PENDING_SACK_ACCOUNT } from "./retailPendingSackService";
import {
  matchesSackPosting,
  matchesPostedSackJournal,
  hasOtherParty,
  type SackVoucher,
  type SackVoucherEntry,
} from "./sackJournalEvidence";
import type Decimal from "decimal.js";

type OriginalReceiptEvidence = {
  supplierId: number;
  locationId: number;
  baseTotal: string;
  voucherId: number | null;
  pendingAccountId: number | null;
  invoiceDate: string;
};

/** Pending-only check also prevents a second receiving reclassification. */
export async function assertSackPendingAssetTx(
  tx: DbTransaction,
  companyId: number,
  sackId: number,
  meta: OriginalReceiptEvidence
) {
  const [priorSubmission] = await tx
    .select({ id: accountingPostingRequests.voucherId })
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.idempotencyKey, `retail-sack-submission:${sackId}`)
      )
    )
    .limit(1);
  if (priorSubmission) throw Error("Pending sack already has a reclassification posting; reconcile before submitting");
  await assertOriginalSackReceiptAssetTx(tx, companyId, sackId, meta);
}

async function readOriginalVoucherId(
  tx: DbTransaction,
  companyId: number,
  sackId: number,
  meta: OriginalReceiptEvidence,
  total: Decimal
) {
  const [marker] = await tx
    .select()
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.idempotencyKey, `retail-pending-sack:${companyId}:${sackId}`)
      )
    )
    .limit(1);
  if (total.isZero()) {
    if (marker || meta.voucherId !== null || meta.pendingAccountId !== null)
      throw Error("Zero-cost sack has unexpected accounting evidence");
    return null;
  }
  if (
    !meta.voucherId ||
    !meta.pendingAccountId ||
    !matchesSackPosting(marker, "retail-pending-sack", sackId, meta.voucherId)
  ) {
    throw Error("Original pending sack posting identity is missing or inconsistent");
  }
  return { voucherId: meta.voucherId, pendingAccountId: meta.pendingAccountId };
}

async function verifyPendingAccount(tx: DbTransaction, companyId: number, pendingAccountId: number) {
  const [account] = await tx
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.companyId, companyId),
        eq(ledgerAccounts.id, pendingAccountId),
        eq(ledgerAccounts.active, true),
        isNull(ledgerAccounts.deletedAt)
      )
    )
    .limit(1);
  if (!account || account.accountType !== "Asset" || account.code !== RETAIL_PENDING_SACK_ACCOUNT)
    throw Error("Pending sack inventory account is not the active registered asset");
}

function matchesUsdEntry(e: SackVoucherEntry) {
  if (e.transactionCurrency !== "USD" || e.rateConvention !== "IDENTITY") return false;
  const debit = new MoneyDecimal(e.transactionDebitAmount ?? "-1"),
    credit = new MoneyDecimal(e.transactionCreditAmount ?? "-1");
  return (
    new MoneyDecimal(e.historicalExchangeRate ?? "-1").eq(1) &&
    debit.eq(e.baseDebitAmount ?? "-2") &&
    credit.eq(e.baseCreditAmount ?? "-2")
  );
}

function requireFrozenUsd(voucher: SackVoucher, entries: SackVoucherEntry[]) {
  if (
    voucher.currency !== "USD" ||
    !new MoneyDecimal(voucher.exchangeRate ?? "-1").eq(1) ||
    !entries.every(matchesUsdEntry)
  )
    throw Error("Original supplier posting is not the frozen USD Factory payable");
}

const zero = (v: unknown) => v !== null && v !== undefined && new MoneyDecimal(String(v)).isZero();
function matchesAssetValue(entry: SackVoucherEntry, total: Decimal, cents: Decimal) {
  return (
    new MoneyDecimal(entry.baseDebitAmount ?? "-1").eq(total) &&
    zero(entry.baseCreditAmount) &&
    new MoneyDecimal(entry.debitAmount ?? "-1").eq(cents) &&
    zero(entry.creditAmount)
  );
}

function matchesPayableValue(entry: SackVoucherEntry, total: Decimal, cents: Decimal) {
  return (
    new MoneyDecimal(entry.baseCreditAmount ?? "-1").eq(total) &&
    zero(entry.baseDebitAmount) &&
    new MoneyDecimal(entry.creditAmount ?? "-1").eq(cents) &&
    zero(entry.debitAmount)
  );
}

function matchesOriginalSides(
  asset: SackVoucherEntry | undefined,
  payable: SackVoucherEntry | undefined,
  total: Decimal,
  voucher: SackVoucher
) {
  if (
    !asset ||
    !payable ||
    asset.id === payable.id ||
    hasOtherParty(asset) ||
    hasOtherParty(payable) ||
    payable.ledgerAccountId !== null
  )
    return false;
  const cents = total.toDecimalPlaces(2);
  return (
    matchesAssetValue(asset, total, cents) &&
    matchesPayableValue(payable, total, cents) &&
    new MoneyDecimal(voucher.totalAmount).eq(cents)
  );
}

/** The original receipt remains authoritative even after submission/offload. */
export async function assertOriginalSackReceiptAssetTx(
  tx: DbTransaction,
  companyId: number,
  sackId: number,
  meta: OriginalReceiptEvidence,
  requireUsd = false
) {
  const total = new MoneyDecimal(meta.baseTotal);

  const evidence = await readOriginalVoucherId(tx, companyId, sackId, meta, total);
  if (evidence === null) return;
  const voucher = await lockVoucherTx(tx, evidence.voucherId, companyId);
  if (
    !matchesPostedSackJournal(voucher, `RETAIL-SACK-${sackId}`, meta.locationId, meta.invoiceDate) ||
    (await liveReversalOfTx(tx, companyId, voucher.id))
  ) {
    throw Error("Original pending sack voucher is unavailable or reversed");
  }
  await verifyPendingAccount(tx, companyId, evidence.pendingAccountId);
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucher.id)))
    .for("update");
  if (entries.length !== 2) throw Error("Pending sack journal must contain exactly two original sides");
  const asset = entries.find((e) => e.ledgerAccountId === meta.pendingAccountId && e.supplierId === null);
  const payable = entries.find((e) => e.supplierId === meta.supplierId);

  if (requireUsd) requireFrozenUsd(voucher, entries);
  if (!matchesOriginalSides(asset, payable, total, voucher))
    throw Error("Original pending asset and supplier credit do not reconcile to sack cost");
}
