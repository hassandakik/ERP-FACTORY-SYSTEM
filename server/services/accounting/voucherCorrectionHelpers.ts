import { isTrackedRetailPosVoucherTx } from "../retail/retailSackPosVoucherGuard";
// Extracted from ./voucherCorrection.ts
import { sql } from "drizzle-orm";
import type { Response } from "express";
import type { Voucher } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { HttpError } from "../../lib/httpError";
import { logger } from "../../lib/logger";
import { STALE_DOCUMENT_CODE, STALE_DOCUMENT_MESSAGE, readVoucherEditVersion } from "./voucher/voucherEditVersion";
import {
  isIntercompanyPairedVoucher,
  INTERCOMPANY_PAIRED_VOUCHER_LOCK_MESSAGE,
  isRetailSackVoucher,
  RETAIL_SACK_VOUCHER_LOCK_MESSAGE,
} from "../../lib/migratedVoucherGuard";
import {
  hasClosedPosCorrectionHistoryTx,
  isClosedPosCorrectionVoucher,
  CLOSED_POS_CORRECTION_IMMUTABLE,
} from "./closedPosCorrectionProtection";
import { resultRows } from "../../lib/queryResult";
import { readCompanyVoucherForUpdate } from "./shared/companyVoucherLock";
import { exactVoucherReversalKey } from "./shared/exactVoucherReversalIdentity";
import {
  readVoucherAuditState,
  writeVoucherAuditTx,
  type VoucherAuditActor,
  type VoucherAuditState,
} from "../../routes/helpers/voucherAuditTrail";
import { type AuditChanges } from "../audit";
import { getDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { isDispatchFinancialVoucherTx } from "../factory/dispatchTripFinancialGuards";
import {
  isFxAgentSettlementVoucherTx,
  FX_AGENT_VOUCHER_LOCKED,
  FX_AGENT_VOUCHER_LOCKED_MESSAGE,
} from "./shared/fxAgentVoucherLock";

export const VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD = "VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD";

export const VOUCHER_CORRECTION_MESSAGES = {
  notFound: "Voucher not found",
  deleted: "This voucher is deleted and cannot be changed or reversed.",
  closedPeriod:
    "This voucher is dated in a closed period and cannot be edited. Reverse it and post a corrected voucher dated in an open period instead.",
  reversedLocked:
    "This voucher has been reversed, or is itself a reversal, and cannot be edited. Post a new voucher instead.",
  reasonRequired: "A reason is required to reverse a voucher.",
  alreadyReversed: "This voucher has already been reversed.",
  reversalOfReversal: "A reversal voucher cannot itself be reversed.",
  optionalNotPosted: "An optional voucher is not posted to the ledger, so there is nothing to reverse.",
  reversalDateClosed: "The reversal date is in a closed period. Choose a date in an open period.",
  reversalDateInvalid: "The reversal date must be a YYYY-MM-DD date.",
} as const;

/** A refusal of the correction policy, with a stable code for the UI. */
export class VoucherCorrectionError extends HttpError {
  constructor(
    statusCode: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {}
  ) {
    super(statusCode, message);
    this.name = "VoucherCorrectionError";
  }

  body(): Record<string, unknown> {
    return { code: this.code, message: this.message, ...this.details };
  }
}

/** The latest closed date of the company's books (inclusive), or null when nothing is closed. */
export async function companyClosedThroughTx(
  tx: Pick<DbTransaction, "execute">,
  companyId: number
): Promise<string | null> {
  const row = resultRows<{ closed_through: string | null }>(
    await tx.execute(sql`
      SELECT greatest(max(period_end_date),public.erp_management_locked_through(${companyId}))::text AS closed_through
        FROM fiscal_period_closures
       WHERE company_id = ${companyId} AND status = 'CLOSED'
    `)
  )[0];
  return row?.closed_through ?? null;
}

export function dateOnly(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value).trim();
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
}

/**
 * Locks the voucher in its company. Without an explicit company, the voucher's
 * own company must be the transaction's scoped company
 * (assertTransactionCompanyScope), so a voucher id from another company is
 * refused rather than locked.
 */
export async function lockVoucherTx(tx: DbTransaction, voucherId: number, companyId?: number): Promise<Voucher> {
  let ownerCompanyId = companyId;
  if (ownerCompanyId === undefined) {
    const owner = resultRows<{ company_id: number }>(
      await tx.execute(sql`SELECT company_id FROM vouchers WHERE id = ${voucherId}`)
    )[0];
    if (!owner) throw new VoucherCorrectionError(404, "VOUCHER_NOT_FOUND", VOUCHER_CORRECTION_MESSAGES.notFound);
    ownerCompanyId = Number(owner.company_id);
    await assertTransactionCompanyScope(tx, ownerCompanyId);
  }
  const voucher = await readCompanyVoucherForUpdate(tx, ownerCompanyId, voucherId);
  if (!voucher) throw new VoucherCorrectionError(404, "VOUCHER_NOT_FOUND", VOUCHER_CORRECTION_MESSAGES.notFound);
  return voucher;
}

/** The live voucher reversing `voucherId`, by link (phase 22) or by the legacy exact-reversal identity. */
export async function liveReversalOfTx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number
): Promise<number | null> {
  const row = resultRows<{ id: number }>(
    await tx.execute(sql`
      SELECT v.id FROM vouchers v
       WHERE v.company_id = ${companyId} AND v.deleted_at IS NULL
         AND (v.reversal_of_voucher_id = ${voucherId}
              OR v.id IN (SELECT apr.voucher_id FROM accounting_posting_requests apr
                           WHERE apr.company_id = ${companyId}
                             AND apr.idempotency_key = ${exactVoucherReversalKey(companyId, voucherId)}))
       ORDER BY v.id LIMIT 1
    `)
  )[0];
  return row ? Number(row.id) : null;
}

export interface VoucherEditCheckOptions {
  /** When given, the voucher must belong to this company (else 404). */
  companyId?: number;
  /** The date the edit sets, when it changes it. */
  newVoucherDate?: string | null;
  newEffectiveDate?: string | null;
  /**
   * "delete" (a soft delete or retirement): a reversal voucher may be removed
   * (the original becomes reversible again), an original with a live reversal
   * may not. Default "edit": neither may be edited.
   */
  purpose?: "edit" | "delete";
  /**
   * Optimistic concurrency (voucherEditVersion.ts): the version the client
   * loaded. A voucher changed since then refuses the edit (409
   * STALE_DOCUMENT). No version is accepted and logged under `route`.
   */
  versionCheck?: { expectedVersion: string | undefined; route: string };
}

export interface VoucherEditContext {
  voucher: Voucher;
  /** Header and lines before the edit, for recordVoucherEditAuditTx. */
  before: VoucherAuditState;
  closedThrough: string | null;
}

async function requireExternallyEditableVoucher(tx: DbTransaction, voucher: Voucher, voucherId: number) {
  if (voucher.sourceModule === "ERP_MANAGEMENT_REVERSAL")
    throw new VoucherCorrectionError(
      409,
      "MANAGEMENT_REVERSAL_IMMUTABLE",
      "Edit the linked replacement voucher instead."
    );
  if (isClosedPosCorrectionVoucher(voucher))
    throw new VoucherCorrectionError(409, "CLOSED_POS_CORRECTION_IMMUTABLE", CLOSED_POS_CORRECTION_IMMUTABLE, {
      voucherId,
    });
  if (isRetailSackVoucher(voucher) || (await isTrackedRetailPosVoucherTx(tx, voucher.companyId, voucher))) {
    throw new VoucherCorrectionError(409, "RETAIL_SACK_VOUCHER_LOCKED", RETAIL_SACK_VOUCHER_LOCK_MESSAGE, {
      voucherId,
    });
  }
  if (isIntercompanyPairedVoucher(voucher)) {
    throw new VoucherCorrectionError(409, "IC_VOUCHER_IMMUTABLE", INTERCOMPANY_PAIRED_VOUCHER_LOCK_MESSAGE, {
      voucherId,
    });
  }
  if (await isDispatchFinancialVoucherTx(tx, voucher.companyId, voucherId)) {
    throw new VoucherCorrectionError(
      409,
      "DISPATCH_TRIP_VOUCHER_LOCKED",
      "This voucher belongs to a finalized Factory truck. Correct it through the Dispatch Management financial reversal workflow.",
      { voucherId }
    );
  }
  if (await isFxAgentSettlementVoucherTx(tx, voucher.companyId, [voucherId])) {
    throw new VoucherCorrectionError(409, FX_AGENT_VOUCHER_LOCKED, FX_AGENT_VOUCHER_LOCKED_MESSAGE, { voucherId });
  }
}

export const PROPERTIES_CUTOVER_VOUCHER_LOCK_MESSAGE =
  "This voucher was locked as history by the Properties cutover. Its date, currency and its lines on the migrated account, suppliers and customers cannot be changed; other lines can. Post a new correcting voucher for the rest.";

/** The Properties cutover guard messages (migrations 0038, 0055). */
const PROPERTIES_CUTOVER_GUARD_MESSAGES = [
  "Historical voucher belongs to its original posting company",
  "Historical voucher entries are protected",
  "Cannot append or redirect entries into historical vouchers",
];

/**
 * Turns a Properties cutover guard refusal (raised in the database, wrapped by
 * the driver) into a 409 the user can act on instead of a redacted 500.
 */
export function sendPropertiesCutoverRefusal(res: Response, error: unknown): boolean {
  for (let current: unknown = error, depth = 0; current && depth < 5; depth++) {
    const message = (current as { message?: unknown }).message;
    if (typeof message === "string" && PROPERTIES_CUTOVER_GUARD_MESSAGES.some((text) => message.includes(text))) {
      res
        .status(409)
        .json({ message: PROPERTIES_CUTOVER_VOUCHER_LOCK_MESSAGE, code: "PROPERTIES_CUTOVER_VOUCHER_LOCKED" });
      return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

async function requireFxEditableVoucher(tx: DbTransaction, voucher: Voucher, _voucherId: number) {
  // System FX revaluation lines are base-only: the generic Journal editor
  // rebuilds lines as USD/IDENTITY, silently manufacturing native USD movements.
  // Edits of these engine-owned journals are allowed by request; only the
  // company-scope check remains.
  // The guard reads under tenant RLS. A counterpart in another company is
  // already readable when its editor scoped the transaction to both companies
  // (updateActiveJournal); re-pointing the transaction there would be refused.
  const scope = getDatabaseScopeRuntimeContext();
  const counterpartInScope =
    scope?.kind === "tenant" &&
    scope.companyId !== voucher.companyId &&
    scope.authorizedCompanyIds.includes(voucher.companyId);
  if (!counterpartInScope) await assertTransactionCompanyScope(tx, voucher.companyId);
}

async function requireCurrentVoucherVersion(
  tx: DbTransaction,
  voucher: Voucher,
  check: NonNullable<VoucherEditCheckOptions["versionCheck"]>
): Promise<void> {
  if (check.expectedVersion === undefined) {
    logger.info("Voucher edit without a version check", {
      module: "vouchers",
      action: "edit-without-version",
      route: check.route,
      voucherId: voucher.id,
      companyId: voucher.companyId,
    });
    return;
  }
  const currentVersion = await readVoucherEditVersion(tx, voucher.id, voucher.companyId);
  if (currentVersion !== check.expectedVersion) {
    throw new VoucherCorrectionError(409, STALE_DOCUMENT_CODE, STALE_DOCUMENT_MESSAGE, {
      voucherId: voucher.id,
      currentVersion,
    });
  }
}

/**
 * Locks the voucher and refuses an in-place edit the correction policy does
 * not allow: a deleted voucher (409 VOUCHER_DELETED), a reversed voucher or a
 * reversal (409 VOUCHER_REVERSED_LOCKED), and a voucher whose current or new
 * date is in a closed period (409 VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD, with
 * `closedThrough` and `reverseRoute`), and, with `versionCheck`, a voucher
 * changed since the client loaded it (409 STALE_DOCUMENT). Call it for financial edits (amounts,
 * lines, dates, optional flag, deletion); description-only edits stay allowed.
 */
export async function assertVoucherEditableTx(
  tx: DbTransaction,
  voucherId: number,
  options: VoucherEditCheckOptions = {}
): Promise<VoucherEditContext> {
  const voucher = await lockVoucherTx(tx, voucherId, options.companyId);
  await requireExternallyEditableVoucher(tx, voucher, voucherId);
  if (voucher.deletedAt) {
    throw new VoucherCorrectionError(409, "VOUCHER_DELETED", VOUCHER_CORRECTION_MESSAGES.deleted, { voucherId });
  }
  if (options.versionCheck) await requireCurrentVoucherVersion(tx, voucher, options.versionCheck);
  await requireFxEditableVoucher(tx, voucher, voucherId);
  const closedThrough = await companyClosedThroughTx(tx, voucher.companyId);
  if (closedThrough) {
    const dates = [voucher.voucherDate, voucher.effectiveDate, options.newVoucherDate, options.newEffectiveDate]
      .map(dateOnly)
      .filter((date): date is string => date !== null);
    if (dates.some((date) => date <= closedThrough)) {
      throw new VoucherCorrectionError(
        409,
        VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD,
        VOUCHER_CORRECTION_MESSAGES.closedPeriod,
        { voucherId, closedThrough, reverseRoute: `/api/vouchers/${voucherId}/reverse` }
      );
    }
  }
  if (voucher.voucherType === "Sales" && (await hasClosedPosCorrectionHistoryTx(tx, voucher.companyId, voucherId))) {
    throw new VoucherCorrectionError(409, "CLOSED_POS_CORRECTION_IMMUTABLE", CLOSED_POS_CORRECTION_IMMUTABLE, {
      voucherId,
    });
  }
  const isReversal = voucher.reversalOfVoucherId != null && options.purpose !== "delete";
  if (isReversal || (await liveReversalOfTx(tx, voucher.companyId, voucherId)) !== null) {
    throw new VoucherCorrectionError(409, "VOUCHER_REVERSED_LOCKED", VOUCHER_CORRECTION_MESSAGES.reversedLocked, {
      voucherId,
    });
  }
  return { voucher, before: await readVoucherAuditState(tx, voucherId), closedThrough };
}

/**
 * The application audit row of an open-period edit: the full header and every
 * line before (from assertVoucherEditableTx) and after (read now), in the
 * edit's transaction, so a failed audit refuses the edit.
 */
export async function recordVoucherEditAuditTx(
  tx: DbTransaction,
  input: {
    voucherId: number;
    before: VoucherAuditState;
    actor: VoucherAuditActor;
    reason?: string | null;
    /** Defaults to "update"; a soft delete passes "delete". */
    action?: "update" | "delete";
    extra?: AuditChanges;
  }
): Promise<VoucherAuditState> {
  const after = await readVoucherAuditState(tx, input.voucherId);
  await writeVoucherAuditTx(tx, {
    actor: { ...input.actor, companyId: input.actor.companyId ?? input.before.voucher?.companyId ?? null },
    action: input.action ?? "update",
    voucherId: input.voucherId,
    before: input.before,
    after,
    extra: { ...(input.extra ?? {}), correctionPolicy: { new: "open-period-edit" } },
    reason: input.reason ?? null,
  });
  return after;
}
