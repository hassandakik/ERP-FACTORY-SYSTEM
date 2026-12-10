import type { DbTransaction } from "../../db";
import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import type {
  PostedVoucher,
  PostedVoucherEntry,
  PostedVoucherWithEntries,
  VoucherEntryInsertFields,
  VoucherInsertFields,
  VoucherWithEntries,
} from "./account/accountingTypes";
import { insertVoucherWithEntriesTx } from "./voucher/voucherPostingService";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { resultRows } from "../../lib/queryResult";
import { PostingValidationError } from "./postingValidationError";
import { allocateVoucherNumberTx } from "./voucher/voucherNumbering";
import { noteRealtimeCompanyWrite } from "../../lib/realtimeWriteScope";
import {
  assertRoundingRemainder,
  buildRoundingEntry,
  predictedLedgerTotals,
  resolveRoundingAccountIdTx,
} from "./engineRounding";
import { GOLDEN_COAST_PHASE11_SOURCE_TYPE as GOLDEN_COAST_MONTHLY_CLOSE_SOURCE_TYPE } from "./shared/goldenCoastCloseIdentity";
import {
  buildPostingRequestFingerprint,
  type PostingSourceIdentity,
  type PostingActor,
  type CentralPostingRequest,
} from "./centralPostingEngineHelpers";
export {
  buildPostingRequestFingerprint,
  populatedPostingTargets,
  hasSupportedPostingTargetShape,
  type PostingSourceIdentity,
  type PostingActor,
  type CentralPostingRequest,
  type ValidatedPostingTotals,
} from "./centralPostingEngineHelpers";
import { validateCentralPostingRequest } from "./centralPostingEngineParts";
export { validateCentralPostingRequest } from "./centralPostingEngineParts";

export { PostingValidationError };

export interface PostingOwnershipValidator {
  validateVoucherOwnership(input: {
    tx: DbTransaction;
    companyId: number;
    voucher: VoucherInsertFields;
    entries: VoucherEntryInsertFields[];
  }): Promise<void>;
}

export interface PostingIdempotencyStore {
  findExisting(input: {
    tx: DbTransaction;
    companyId: number;
    source: PostingSourceIdentity;
    requestFingerprint: string;
  }): Promise<PostedVoucherWithEntries | null>;
  record(input: {
    tx: DbTransaction;
    companyId: number;
    voucherId: number;
    source: PostingSourceIdentity;
    requestFingerprint: string;
  }): Promise<void>;
}

export interface PostingAuditWriter {
  recordPosting(input: {
    tx: DbTransaction;
    companyId: number;
    voucherId: number;
    source: PostingSourceIdentity;
    actor: PostingActor;
    debitTotal: string;
    creditTotal: string;
  }): Promise<void>;
}

export interface CentralPostingDependencies {
  ownership: PostingOwnershipValidator;
  idempotency: PostingIdempotencyStore;
  audit: PostingAuditWriter;
}

export interface CentralPostingResult<V = unknown, E = unknown> extends VoucherWithEntries<V, E> {
  replayed: boolean;
}

function accountingPeriod(request: CentralPostingRequest): string {
  const accountingDate = String(request.voucher.effectiveDate ?? request.voucher.voucherDate ?? "");
  return accountingDate.slice(0, 7);
}

async function assertPostingPeriodOpen(
  tx: DbTransaction,
  companyId: number,
  request: CentralPostingRequest
): Promise<void> {
  const periodMonth = accountingPeriod(request);
  if (!/^\d{4}-\d{2}$/.test(periodMonth)) return;

  const closeKey = `${GOLDEN_COAST_MONTHLY_CLOSE_SOURCE_TYPE}:${companyId}:${periodMonth}`;
  const result = await tx.execute(sql`
    SELECT 1 AS finalized
    FROM sp_profit_splits s
    WHERE s.company_id = ${companyId}
      AND s.period_month = ${periodMonth}
      AND s.finalized_at IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM accounting_posting_requests apr
        WHERE apr.company_id = s.company_id
          AND apr.source_type = ${GOLDEN_COAST_MONTHLY_CLOSE_SOURCE_TYPE}
          AND apr.idempotency_key = ${closeKey}
      )
    LIMIT 1
  `);

  if (resultRows(result)[0]) {
    throw new PostingValidationError(
      "POSTING_PERIOD_FINALIZED",
      `Accounting period ${periodMonth} is finalized by the Golden Coast monthly close and cannot accept new voucher postings`
    );
  }
}

/**
 * Canonical transaction-owned voucher posting boundary.
 *
 * The caller supplies an existing transaction so required source-document,
 * inventory, and secondary-ledger effects can share the same commit. The
 * boundary validates the posting before writes, asserts transaction-local company
 * scope for compatible PostgreSQL RLS policies, enforces company ownership,
 * performs deterministic idempotency lookup/recording, and writes audit data
 * before the transaction is allowed to commit.
 *
 * `replayed` lets callers avoid repeating non-transactional compatibility side
 * effects when the same idempotency key is submitted more than once.
 */
export async function postBalancedVoucherTx(
  // Reached with a caller-generic TTransaction as well as a drizzle handle.
  tx: DbTransaction,
  request: CentralPostingRequest,
  dependencies: CentralPostingDependencies
): Promise<CentralPostingResult<PostedVoucher, PostedVoucherEntry>> {
  const totals = validateCentralPostingRequest(request);
  const companyId = request.voucher.companyId;
  const requestFingerprint = buildPostingRequestFingerprint(request);

  await assertTransactionCompanyScope(tx, companyId);

  const existing = await dependencies.idempotency.findExisting({
    tx,
    companyId,
    source: request.source,
    requestFingerprint,
  });
  if (existing) return { ...existing, replayed: true };
  // Tell that company's open screens, also when it is not the acting company
  // (an intercompany counterpart).
  noteRealtimeCompanyWrite(companyId);

  await assertPostingPeriodOpen(tx, companyId, request);

  await dependencies.ownership.validateVoucherOwnership({
    tx,
    companyId,
    voucher: request.voucher,
    entries: request.entries,
  });

  // Phase 22 A, PE8/G9: a voucher without a number gets the next gapless
  // number of its company / type / year, allocated in this transaction (a
  // rollback releases it). A replay above returned before any allocation.
  const voucherNumber =
    request.voucher.voucherNumber?.trim() ||
    (await allocateVoucherNumberTx(tx, {
      companyId,
      voucherType: request.voucher.voucherType,
      voucherDate: request.voucher.voucherDate,
    }));

  // Phase 22 A, D3: the 2 dp base remainder of per-line conversion goes to the
  // company's ROUNDING account, so the voucher balances exactly.
  const ledger = predictedLedgerTotals(request.voucher, request.entries);
  let entries = request.entries;
  let voucher: VoucherInsertFields = { ...request.voucher, voucherNumber };
  let finalTotals = totals;
  if (!ledger.remainder.isZero()) {
    assertRoundingRemainder(ledger.remainder, request.entries.length, voucherNumber);
    const roundingAccountId = await resolveRoundingAccountIdTx(tx, companyId);
    entries = [...request.entries, buildRoundingEntry(roundingAccountId, ledger.remainder)];
    const balancedTotal = Decimal.max(ledger.debit, ledger.credit).toFixed(2);
    // A debit-side ROUNDING line raises the debit total: the header follows it.
    if (ledger.remainder.isNegative()) voucher = { ...voucher, totalAmount: balancedTotal };
    finalTotals = { debitTotal: balancedTotal, creditTotal: balancedTotal };
  }

  const result = await insertVoucherWithEntriesTx(tx, voucher, entries, request.source);

  await dependencies.idempotency.record({
    tx,
    companyId,
    voucherId: result.voucher.id,
    source: request.source,
    requestFingerprint,
  });

  await dependencies.audit.recordPosting({
    tx,
    companyId,
    voucherId: result.voucher.id,
    source: request.source,
    actor: request.actor ?? {},
    debitTotal: finalTotals.debitTotal,
    creditTotal: finalTotals.creditTotal,
  });

  return { ...result, replayed: false };
}
