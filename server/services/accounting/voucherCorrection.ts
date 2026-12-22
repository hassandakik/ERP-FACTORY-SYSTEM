/**
 * Posted voucher correction policy (phase 22 A; PE9/G4/G10):
 * - Edit a posted voucher in place only in an OPEN period, writing the full
 *   before/after application audit row in the edit transaction. The phase 21
 *   database trigger also records row images.
 * - CLOSED periods reject edits with 409 VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD;
 *   use POST /api/vouchers/:id/reverse to reverse and re-post instead.
 * - Posted-to-optional is an audited edit, and refused in CLOSED periods.
 *
 * Writers call assertVoucherEditableTx, change the voucher and call
 * recordVoucherEditAuditTx in the same transaction, or use reverseVoucherTx.
 * The latest CLOSED fiscal_period_closures end date defines the books lock;
 * closedPeriodGuard.ts stays the database backstop.
 */
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { Response } from "express";

import { type Voucher } from "@shared/schema";
import type { DbTransaction } from "../../db";
import {
  isIntercompanyPairedVoucher,
  INTERCOMPANY_PAIRED_VOUCHER_LOCK_MESSAGE,
  isRentalWorkflowVoucher,
  RENTAL_WORKFLOW_VOUCHER_LOCK_MESSAGE,
} from "../../lib/migratedVoucherGuard";
import { resultRows } from "../../lib/queryResult";
import { readVoucherAuditState } from "../../routes/helpers/voucherAuditTrail";
import { writeAuditEvent } from "../audit";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { isDispatchFinancialVoucherTx } from "../factory/dispatchTripFinancialGuards";
import type { PostedVoucher, PostedVoucherEntry } from "./account/accountingTypes";
import { postBalancedVoucherTx, type CentralPostingDependencies, type PostingActor } from "./centralPostingEngine";
import { companyBusinessDate } from "./companyBusinessDate";
import { applyEmployeeBalanceDeltasTx } from "./employeeBalancePosting";
import { ledgerExactMirrorLine } from "./voucher/voucherCorrectionLedgerMirror";
import { assertExactReversalAllowedTx, buildExactVoucherReversal } from "./voucherReversal";
import {
  isFxAgentSettlementVoucherTx,
  FX_AGENT_VOUCHER_LOCKED,
  FX_AGENT_VOUCHER_LOCKED_MESSAGE,
} from "./shared/fxAgentVoucherLock";
import { factoryWalletRevaluationSourceIdTx } from "./automaticFxVoucherGuard";
import {
  VOUCHER_CORRECTION_MESSAGES,
  VoucherCorrectionError,
  companyClosedThroughTx,
  dateOnly,
  lockVoucherTx,
  liveReversalOfTx,
} from "./voucherCorrectionHelpers";
export {
  VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD,
  VOUCHER_CORRECTION_MESSAGES,
  VoucherCorrectionError,
  companyClosedThroughTx,
  assertVoucherEditableTx,
  recordVoucherEditAuditTx,
  type VoucherEditCheckOptions,
  type VoucherEditContext,
} from "./voucherCorrectionHelpers";

/** Sends a VoucherCorrectionError as `{ code, message, ...details }`; false for any other error. */
export function sendVoucherCorrectionRefusal(res: Response, error: unknown): boolean {
  if (!(error instanceof VoucherCorrectionError)) return false;
  res.status(error.statusCode).json(error.body());
  return true;
}

export interface ReverseVoucherInput {
  voucherId: number;
  /** When given, the voucher must belong to this company. */
  companyId?: number;
  /** YYYY-MM-DD in an open period; defaults to the company's business date. */
  reversalDate?: string | null;
  reason: string;
  actor: PostingActor;
  description?: string | null;
}

export interface ReverseVoucherResult {
  original: Voucher;
  reversal: PostedVoucher;
  entries: PostedVoucherEntry[];
}

/**
 * Reverses a posted voucher: one mirror voucher (debits and credits swapped,
 * both currency sides and every target inherited), numbered and posted through
 * the central engine on `reversalDate`, linked by
 * `vouchers.reversal_of_voucher_id`, audited (`reverse`, with the reason) in
 * the same transaction. The original is never changed. Refused: a deleted or
 * optional original, a reversal, a voucher already reversed (409
 * VOUCHER_ALREADY_REVERSED; the partial unique index is the backstop), a
 * reversal date in a closed period, and a stock voucher after the
 * perpetual-inventory cut-over (409 PERPETUAL_INVENTORY_ACTIVE). Employee
 * balances follow the reversal lines. Linked sub-ledger documents (stock,
 * invoices, order charges) are not changed: correct them through their own
 * documents.
 */
export async function reverseVoucherTx(
  tx: DbTransaction,
  input: ReverseVoucherInput,
  dependencies: CentralPostingDependencies
): Promise<ReverseVoucherResult> {
  const reason = String(input.reason ?? "").trim();
  if (!reason) {
    throw new VoucherCorrectionError(
      400,
      "VOUCHER_REVERSAL_REASON_REQUIRED",
      VOUCHER_CORRECTION_MESSAGES.reasonRequired
    );
  }
  const original = await lockVoucherTx(tx, input.voucherId, input.companyId);
  assertStandaloneVoucher(original);
  const companyId = original.companyId;
  await assertTransactionCompanyScope(tx, companyId);
  if (await isDispatchFinancialVoucherTx(tx, companyId, original.id)) {
    throw new VoucherCorrectionError(
      409,
      "DISPATCH_TRIP_VOUCHER_LOCKED",
      "Trip-owned vouchers cannot be individually reversed. Use Dispatch Management financial reversal.",
      { voucherId: original.id }
    );
  }
  await assertNotFxSourceVoucherTx(tx, companyId, original.id);

  if (original.deletedAt) {
    throw new VoucherCorrectionError(409, "VOUCHER_DELETED", VOUCHER_CORRECTION_MESSAGES.deleted, {
      voucherId: original.id,
    });
  }
  if (original.optional) {
    throw new VoucherCorrectionError(409, "VOUCHER_REVERSAL_OPTIONAL", VOUCHER_CORRECTION_MESSAGES.optionalNotPosted);
  }
  if (original.reversalOfVoucherId != null) {
    throw new VoucherCorrectionError(
      409,
      "VOUCHER_REVERSAL_CHAIN_FORBIDDEN",
      VOUCHER_CORRECTION_MESSAGES.reversalOfReversal
    );
  }
  const existingReversal = await liveReversalOfTx(tx, companyId, original.id);
  if (existingReversal !== null) {
    throw new VoucherCorrectionError(409, "VOUCHER_ALREADY_REVERSED", VOUCHER_CORRECTION_MESSAGES.alreadyReversed, {
      voucherId: original.id,
      reversalVoucherId: existingReversal,
    });
  }

  const reversalDate = input.reversalDate ? dateOnly(input.reversalDate) : await companyBusinessDate(companyId, tx);
  if (!reversalDate) {
    throw new VoucherCorrectionError(
      400,
      "VOUCHER_REVERSAL_DATE_INVALID",
      VOUCHER_CORRECTION_MESSAGES.reversalDateInvalid
    );
  }
  const closedThrough = await companyClosedThroughTx(tx, companyId);
  if (closedThrough && reversalDate <= closedThrough) {
    throw new VoucherCorrectionError(
      409,
      "VOUCHER_REVERSAL_DATE_CLOSED",
      VOUCHER_CORRECTION_MESSAGES.reversalDateClosed,
      {
        closedThrough,
      }
    );
  }
  await assertExactReversalAllowedTx(tx, companyId, original.id);

  const originalState = await readVoucherAuditState(tx, original.id);
  const built = buildExactVoucherReversal({
    companyId,
    originalVoucherId: original.id,
    original: { voucher: original, entries: originalState.entries },
    // Replaced below: the engine allocates the reversal's gapless number.
    reversalVoucherNumber: "allocated-by-engine",
    reversalDate,
    description: input.description ?? `Reversal of ${original.voucherNumber}: ${reason}`,
  });

  // The mirror is posted on the 6 dp base of each line (or, for a line without
  // its currency fields, on its 2 dp ledger amount as USD at rate 1), so every
  // line stores exactly the ledger amount of the original line, swapped.
  const entries = built.entries.map(ledgerExactMirrorLine);
  const totalAmount = entries
    .reduce((sum, entry) => sum.plus(new Decimal(entry.debitAmount ?? "0")), new Decimal(0))
    .toFixed();

  // A reversal retired later frees the original for a new one: each attempt has its own identity.
  const priorAttempts = resultRows<{ attempts: string | number }>(
    await tx.execute(sql`
      SELECT COUNT(*) AS attempts FROM vouchers
       WHERE company_id = ${companyId} AND reversal_of_voucher_id = ${original.id}
    `)
  )[0];
  const attempt = Number(priorAttempts?.attempts ?? 0) + 1;

  const posted = await postBalancedVoucherTx(
    tx,
    {
      voucher: {
        ...built.voucher,
        totalAmount,
        voucherNumber: undefined,
        optional: false,
        reversalOfVoucherId: original.id,
      },
      entries,
      source: {
        sourceType: "voucher-correction-reversal",
        sourceId: `${original.id}:${attempt}`,
        idempotencyKey: `voucher-correction-reversal:${companyId}:${original.id}:${attempt}`,
      },
      actor: { ...input.actor, reason },
    },
    dependencies
  );

  await applyEmployeeBalanceDeltasTx({
    tx,
    companyId,
    entries: posted.entries,
    direction: "apply",
    missingEmployeeBehavior: "skip",
  });

  await writeAuditEvent(
    {
      userId: input.actor.userId == null ? undefined : String(input.actor.userId),
      username: input.actor.username ?? undefined,
      companyId,
      action: "reverse",
      tableName: "vouchers",
      recordId: original.id,
      recordIdentifier: original.voucherNumber,
      changes: {
        reversal: {
          new: {
            voucherId: posted.voucher.id,
            voucherNumber: posted.voucher.voucherNumber,
            reversalDate,
          },
        },
        entryRows: { old: originalState.entries, new: posted.entries },
      },
      reason,
    },
    tx
  );

  return { original, reversal: posted.voucher, entries: posted.entries };
}

/** FX wallet revaluations follow their EUR rate; FX agent settlements stay linked to their native EUR movement. */
async function assertNotFxSourceVoucherTx(tx: DbTransaction, companyId: number, voucherId: number): Promise<void> {
  if (await factoryWalletRevaluationSourceIdTx(tx, companyId, voucherId)) {
    throw new VoucherCorrectionError(
      409,
      "FX_REVALUATION_VOUCHER_IMMUTABLE",
      "Change the EUR rate in Factory Settings instead of reversing its revaluation journal."
    );
  }
  if (await isFxAgentSettlementVoucherTx(tx, companyId, [voucherId])) {
    throw new VoucherCorrectionError(409, FX_AGENT_VOUCHER_LOCKED, FX_AGENT_VOUCHER_LOCKED_MESSAGE, { voucherId });
  }
}

function assertStandaloneVoucher(original: Voucher) {
  if (isRentalWorkflowVoucher(original)) {
    throw new VoucherCorrectionError(409, "RENTAL_VOUCHER_WORKFLOW_LOCKED", RENTAL_WORKFLOW_VOUCHER_LOCK_MESSAGE, {
      voucherId: original.id,
    });
  }
  if (isIntercompanyPairedVoucher(original)) {
    throw new VoucherCorrectionError(409, "IC_VOUCHER_IMMUTABLE", INTERCOMPANY_PAIRED_VOUCHER_LOCK_MESSAGE, {
      voucherId: original.id,
    });
  }
}
