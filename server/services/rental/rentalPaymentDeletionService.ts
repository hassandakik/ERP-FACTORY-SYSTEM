import { and, eq, inArray, sql } from "drizzle-orm";
import { autoTransferCounterpartiesForPaymentGroup, runWithAutoTransferCounterparties } from "./autoTransferScope";
import { db, type DbTransaction } from "../../db";
import { propertyPayments } from "@shared/schema";
import { formatServerMessage } from "@shared/i18n/serverMessages";
import {
  hashPaymentGroupId,
  type DeleteRentalPaymentInput,
  type DeleteRentalPaymentResult,
} from "./rentalPaymentDeletionServiceHelpers";
import {
  recomputeLedgerPaidTotalsTx,
  resetGuaranteeContractsTx,
  retireAdvanceRecognitionTx,
  retireLegacyPrepaidRepairsTx,
  retireLinkedTransfersTx,
  retirePaymentVouchersTx,
  type RentalPaymentRow,
} from "./rentalPaymentDeletionVoucherSteps";
export type {
  RentalModule,
  DeleteRentalPaymentInput,
  DeleteRentalPaymentResult,
} from "./rentalPaymentDeletionServiceHelpers";

export async function deleteRentalPaymentGroup(input: DeleteRentalPaymentInput): Promise<DeleteRentalPaymentResult> {
  return runWithAutoTransferCounterparties(
    await autoTransferCounterpartiesForPaymentGroup(input.companyId, input.paymentId),
    () => db.transaction((tx) => deleteRentalPaymentGroupTx(tx, input))
  );
}

function seedPaymentFilter(input: DeleteRentalPaymentInput) {
  return and(
    eq(propertyPayments.id, input.paymentId),
    eq(propertyPayments.companyId, input.companyId),
    eq(propertyPayments.module, input.module)
  );
}

function notFound(paymentGroupId: string | null): DeleteRentalPaymentResult {
  return {
    found: false,
    paymentGroupId,
    deletedPaymentIds: [],
    deletedCount: 0,
  };
}

async function deleteRentalPaymentGroupTx(
  tx: DbTransaction,
  input: DeleteRentalPaymentInput
): Promise<DeleteRentalPaymentResult> {
  const [initialSeed] = await tx.select().from(propertyPayments).where(seedPaymentFilter(input));

  if (!initialSeed) return notFound(null);

  const lifecycleKey =
    initialSeed.paymentGroupId ?? `legacy-rental-payment:${input.companyId}:${input.module}:${input.paymentId}`;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${hashPaymentGroupId(lifecycleKey)})`);

  const [seed] = await tx.select().from(propertyPayments).where(seedPaymentFilter(input)).for("update");

  if (!seed) return notFound(initialSeed.paymentGroupId ?? null);
  return deleteLockedPaymentGroupTx(tx, input, seed);
}

async function lockPaymentGroupRowsTx(tx: DbTransaction, input: DeleteRentalPaymentInput, seed: RentalPaymentRow) {
  if (!seed.paymentGroupId) return [seed];
  return tx
    .select()
    .from(propertyPayments)
    .where(
      and(
        eq(propertyPayments.companyId, input.companyId),
        eq(propertyPayments.module, input.module),
        eq(propertyPayments.paymentGroupId, seed.paymentGroupId)
      )
    )
    .orderBy(propertyPayments.id)
    .for("update");
}

async function deleteLockedPaymentGroupTx(
  tx: DbTransaction,
  input: DeleteRentalPaymentInput,
  seed: RentalPaymentRow
): Promise<DeleteRentalPaymentResult> {
  const groupRows = await lockPaymentGroupRowsTx(tx, input, seed);

  if (groupRows.some((row) => row.sourceBookUsd != null)) {
    throw Object.assign(new Error(formatServerMessage("RENTAL_SOURCE_PAYMENT_NOT_DELETABLE", "en")), {
      status: 409,
    });
  }
  if (groupRows.some((row) => row.postingStatus === "HISTORICAL")) {
    throw Object.assign(new Error("Inherited rental history is read-only."), { status: 409 });
  }
  const paymentIds = groupRows.map((row) => row.id);
  const ledgerRowIds = [...new Set(groupRows.map((row) => row.ledgerRowId).filter((id): id is number => !!id))];
  const voucherIds = [...new Set(groupRows.map((row) => row.voucherId).filter((id): id is number => !!id))];
  const ctx = { tx, input, seed, groupRows, paymentIds, ledgerRowIds };

  await retireLinkedTransfersTx(tx, paymentIds, input.actor);
  const recognitionNumbers = await retirePaymentVouchersTx(ctx, voucherIds);
  await retireAdvanceRecognitionTx(ctx, recognitionNumbers);
  await resetGuaranteeContractsTx(tx, groupRows);
  await retireLegacyPrepaidRepairsTx(ctx);

  await tx.delete(propertyPayments).where(inArray(propertyPayments.id, paymentIds));
  await recomputeLedgerPaidTotalsTx(tx, ledgerRowIds);

  return {
    found: true,
    paymentGroupId: seed.paymentGroupId ?? null,
    deletedPaymentIds: paymentIds,
    deletedCount: paymentIds.length,
  };
}
