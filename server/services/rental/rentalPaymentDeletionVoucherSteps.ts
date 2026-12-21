// Extracted from ./rentalPaymentDeletionService.ts
import { and, eq, inArray, isNull, like, notInArray, or, sql } from "drizzle-orm";
import { retireVouchersTx, type VoucherRetirementActor } from "../accounting/voucher-retirement/voucherRetirement";
import type { DbTransaction } from "../../db";
import {
  interCompanyTransfers,
  propertyContracts,
  propertyMonthlyLedger,
  propertyPayments,
  vouchers,
} from "@shared/schema";
import { removeFactoryDaybookMirrorTx } from "../accounting/factoryDaybookMirrorRemoval";
import { recognitionVoucherNumber, type DeleteRentalPaymentInput } from "./rentalPaymentDeletionServiceHelpers";

export type RentalPaymentRow = typeof propertyPayments.$inferSelect;

/** The locked payment group being deleted, shared by every step of the one transaction. */
export interface RentalPaymentDeletionContext {
  tx: DbTransaction;
  input: DeleteRentalPaymentInput;
  seed: RentalPaymentRow;
  groupRows: RentalPaymentRow[];
  paymentIds: number[];
  ledgerRowIds: number[];
}

async function retireOneVoucherTx(ctx: RentalPaymentDeletionContext, voucherId: number, reason: string) {
  await retireVouchersTx(ctx.tx, {
    companyId: ctx.input.companyId,
    voucherIds: [voucherId],
    reason,
    actor: ctx.input.actor,
  });
  await removeFactoryDaybookMirrorTx({ tx: ctx.tx, companyId: ctx.input.companyId, voucherId });
}

async function retireTransferLegTx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number,
  actor: VoucherRetirementActor | null | undefined
) {
  await retireVouchersTx(tx, {
    companyId,
    voucherIds: [voucherId],
    reason: "rental-payment-delete-transfer-leg",
    actor,
  });
  await removeFactoryDaybookMirrorTx({ tx, voucherId });
}

export async function retireLinkedTransfersTx(
  tx: DbTransaction,
  paymentIds: number[],
  actor: VoucherRetirementActor | null | undefined
) {
  const linkedTransfers = await tx
    .select()
    .from(interCompanyTransfers)
    .where(inArray(interCompanyTransfers.sourcePaymentId, paymentIds));

  for (const transfer of linkedTransfers) {
    const fromVoucherId = transfer.fromVoucherId;
    const toVoucherId = transfer.toVoucherId;
    await tx.delete(interCompanyTransfers).where(eq(interCompanyTransfers.id, transfer.id));
    // Phase 21 (B): each leg is retired (soft delete with its lines, number
    // released, one audit row with the actor, in this transaction) instead
    // of a plain unaudited soft delete.
    if (fromVoucherId) await retireTransferLegTx(tx, transfer.fromCompanyId, fromVoucherId, actor);
    if (toVoucherId) await retireTransferLegTx(tx, transfer.toCompanyId, toVoucherId, actor);
  }
}

// Capture the exact linked cash voucher number before retirement changes it.
// Only posted payment vouchers can own an advance-recognition journal.
async function capturedRecognitionNumberTx(ctx: RentalPaymentDeletionContext, voucherId: number) {
  const { seed, input } = ctx;
  if (!seed.paymentGroupId) return null;
  if (!ctx.groupRows.some((row) => row.postingStatus === "POSTED" && row.voucherId === voucherId)) return null;
  const [paymentVoucher] = await ctx.tx
    .select({ voucherNumber: vouchers.voucherNumber })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.id, voucherId),
        eq(vouchers.companyId, input.companyId),
        eq(vouchers.voucherType, "Payment"),
        isNull(vouchers.deletedAt)
      )
    )
    .for("update");
  if (!paymentVoucher) return null;
  return recognitionVoucherNumber(String(seed.paymentDate), seed.paymentGroupId, paymentVoucher.voucherNumber);
}

async function retireAdvanceClearingTx(ctx: RentalPaymentDeletionContext, voucherId: number) {
  const { tx, input } = ctx;
  const clearing = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, input.companyId),
        eq(vouchers.voucherNumber, `AP-CLEAR-${voucherId}`),
        isNull(vouchers.deletedAt)
      )
    )
    .for("update");
  if (clearing.length === 0) return;
  await retireVouchersTx(tx, {
    companyId: input.companyId,
    voucherIds: clearing.map((row) => row.id),
    reason: "rental-payment-delete-advance-clearing",
    actor: input.actor,
  });
  for (const row of clearing) {
    await removeFactoryDaybookMirrorTx({ tx, companyId: input.companyId, voucherId: row.id });
  }
}

/** Retires every payment voucher no other payment still references; returns the recognition journal numbers. */
export async function retirePaymentVouchersTx(ctx: RentalPaymentDeletionContext, voucherIds: number[]) {
  const recognitionNumbers = new Set<string>();
  for (const voucherId of voucherIds) {
    const [outsideReference] = await ctx.tx
      .select({ id: propertyPayments.id })
      .from(propertyPayments)
      .where(and(eq(propertyPayments.voucherId, voucherId), notInArray(propertyPayments.id, ctx.paymentIds)))
      .limit(1);
    if (outsideReference) continue;

    const number = await capturedRecognitionNumberTx(ctx, voucherId);
    if (number) recognitionNumbers.add(number);
    // Retire, do not merely set deleted_at: the source must be able to
    // post again without an old voucher number or idempotency marker
    // claiming the replacement. All effects stay in this transaction.
    await retireOneVoucherTx(ctx, voucherId, "rental-payment-delete");
    await retireAdvanceClearingTx(ctx, voucherId);
  }
  return recognitionNumbers;
}

async function lockRecognitionVouchersTx(
  ctx: RentalPaymentDeletionContext,
  paymentGroupId: string,
  recognitionNumbers: Set<string>
) {
  const { input, ledgerRowIds } = ctx;
  const recognitionSourceId = `${input.companyId}:${paymentGroupId}:advance-recognition`;
  return ctx.tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, input.companyId),
        inArray(vouchers.voucherNumber, [...recognitionNumbers]),
        eq(vouchers.voucherType, "Journal"),
        isNull(vouchers.deletedAt),
        // Prefer the exact source identity. Legacy journals without an engine
        // identity must still be linked to this payment's monthly rows.
        or(
          sql`EXISTS (SELECT 1 FROM accounting_posting_requests apr
                    WHERE apr.company_id=${input.companyId} AND apr.voucher_id=${vouchers.id}
                      AND apr.source_type='rental-payment' AND apr.source_id=${recognitionSourceId})`,
          ledgerRowIds.length > 0
            ? sql`NOT EXISTS (SELECT 1 FROM accounting_posting_requests apr
                        WHERE apr.company_id=${input.companyId} AND apr.voucher_id=${vouchers.id})
                        AND EXISTS (SELECT 1 FROM property_monthly_ledger ml
                          WHERE ml.accrual_voucher_id=${vouchers.id}
                            AND ml.id IN (${sql.join(
                              ledgerRowIds.map((id) => sql`${id}`),
                              sql`, `
                            )}))`
            : undefined
        )
      )
    )
    .for("update");
}

export async function retireAdvanceRecognitionTx(ctx: RentalPaymentDeletionContext, recognitionNumbers: Set<string>) {
  const paymentGroupId = ctx.seed.paymentGroupId;
  if (!paymentGroupId || recognitionNumbers.size === 0) return;
  const recognitionRows = await lockRecognitionVouchersTx(ctx, paymentGroupId, recognitionNumbers);

  for (const recognition of recognitionRows) {
    await retireOneVoucherTx(ctx, recognition.id, "rental-payment-delete-advance-recognition");
    if (ctx.ledgerRowIds.length > 0) {
      await ctx.tx
        .update(propertyMonthlyLedger)
        .set({ accrualVoucherId: null, usedAdvanceAccount: false })
        .where(
          and(
            inArray(propertyMonthlyLedger.id, ctx.ledgerRowIds),
            eq(propertyMonthlyLedger.accrualVoucherId, recognition.id)
          )
        );
    }
  }
}

export async function resetGuaranteeContractsTx(tx: DbTransaction, groupRows: RentalPaymentRow[]) {
  const guaranteeContractIds = [
    ...new Set(
      groupRows
        .filter((row) => row.notes?.includes("[Guarantee release]") || row.notes?.includes("[Guarantee Received]"))
        .map((row) => row.contractId)
        .filter((id): id is number => !!id)
    ),
  ];
  if (guaranteeContractIds.length > 0) {
    await tx
      .update(propertyContracts)
      .set({ guaranteePostedToStatement: false })
      .where(inArray(propertyContracts.id, guaranteeContractIds));
  }
}

async function retireLegacyPrepaidRepairTx(ctx: RentalPaymentDeletionContext, ledgerRowId: number) {
  const { tx, input } = ctx;
  const legacyRepairVouchers = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, input.companyId),
        isNull(vouchers.deletedAt),
        or(
          eq(vouchers.voucherNumber, `LEGACY-PREPAID-REC-${input.companyId}-${ledgerRowId}`),
          like(vouchers.voucherNumber, `LEGACY-PREPAID-RECLASS-${input.companyId}-${ledgerRowId}%`)
        )
      )
    )
    .for("update");

  const legacyVoucherIds = legacyRepairVouchers.map((voucher) => voucher.id);
  for (const legacyVoucherId of legacyVoucherIds) {
    await retireOneVoucherTx(ctx, legacyVoucherId, "rental-payment-delete-prepaid-repair");
  }

  if (legacyVoucherIds.length > 0) {
    await tx
      .update(propertyMonthlyLedger)
      .set({ accrualVoucherId: null, usedPrepaidAccount: false, usedAdvanceAccount: false })
      .where(
        and(
          eq(propertyMonthlyLedger.id, ledgerRowId),
          inArray(propertyMonthlyLedger.accrualVoucherId, legacyVoucherIds)
        )
      );
  }
}

// Legacy prepaid repair vouchers are derived from the exact payment set for a
// ledger row. Deleting any contributing payment invalidates those derived
// postings, so clear them atomically and let the normal daily accrual/repair
// pass rebuild the correct state from the remaining posted payments.
export async function retireLegacyPrepaidRepairsTx(ctx: RentalPaymentDeletionContext) {
  for (const ledgerRowId of ctx.ledgerRowIds) {
    await retireLegacyPrepaidRepairTx(ctx, ledgerRowId);
  }
}

export async function recomputeLedgerPaidTotalsTx(tx: DbTransaction, ledgerRowIds: number[]) {
  for (const ledgerRowId of ledgerRowIds) {
    await tx.execute(sql`
        WITH remaining AS (
          SELECT COALESCE(SUM(pp.amount::numeric), 0) AS posted_total
          FROM property_payments pp
          WHERE pp.ledger_row_id = ${ledgerRowId}
            AND pp.posting_status IN ('POSTED','HISTORICAL')
        )
        UPDATE property_monthly_ledger ml
        SET paid_amount = remaining.posted_total,
            used_prepaid_account = CASE
              WHEN remaining.posted_total = 0 THEN false
              ELSE ml.used_prepaid_account
            END,
            used_advance_account = CASE
              WHEN remaining.posted_total = 0 THEN false
              ELSE ml.used_advance_account
            END
        FROM remaining
        WHERE ml.id = ${ledgerRowId}
      `);
  }
}
