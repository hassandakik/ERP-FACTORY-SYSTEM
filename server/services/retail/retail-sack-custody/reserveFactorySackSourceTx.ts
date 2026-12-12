/**
 * Phase 1: reserve a posted physical bale exactly once across all Retail
 * destinations, and record the reciprocal receiving identity. Both records
 * share the caller's transaction; this is not a stock receipt or a payable.
 */
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { retailStockOperations } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { assertHardenedFinancialSchemaTx } from "../../factory/assertHardenedFinancialSchemaTx";
import { findTripPoExportTx } from "../../../routes/factory/customer-orders/loadingDispatchPoExportData";
import { readFactorySackSourceTx } from "./readFactorySackSourceTx";
import { lockSackReceiptNamespaceTx, assertSackReferenceUnclaimedTx } from "./retailSackReceiptReferenceGuard";
import { retailSackSourceKey, assertSackSourceReplay } from "./retailSackSourceIdentity.mjs";
import {
  FACTORY_RETAIL_CLAIM,
  RETAIL_SOURCE_RESERVATION,
  factoryRetailPairSchema,
  requireAuthorizedSackPairTx,
  validateSackPairOwnershipTx,
  loadFactoryRetailSackPairTx,
  requireSackReceivingLocationTx,
} from "./factoryRetailSackPair";

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const reserveFactorySackSchema = factoryRetailPairSchema.extend({
  receivingLocationId: id,
  orderId: id,
  dispatchId: id,
  baleId: id,
  expectedRevision: id,
  expectedSourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  expectedOrderChargeFingerprint: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  expectedPayableCost: z
    .string()
    .regex(/^\d{1,14}\.\d{2}$/)
    .optional(),
});
const identitySchema = factoryRetailPairSchema.extend({
  receivingLocationId: id,
  orderId: id,
  dispatchId: id,
  financialId: id,
  revision: id,
  baleId: id,
  baleReference: z.string().trim().min(1).max(191),
  sourceScanId: z.string().regex(/^\d+$/),
  sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  baleType: z.string().optional(),
  articleCode: z.string().optional(),
  goodsCost: z.string().regex(/^\d{1,18}\.\d{2}$/),
  allocationVersion: z.literal(1).optional(),
  orderChargeCost: z
    .string()
    .regex(/^\d{1,14}\.\d{2}$/)
    .optional(),
  orderChargeFingerprint: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  billableChargeCost: z
    .string()
    .regex(/^\d{1,14}\.\d{2}$/)
    .optional(),
  discountCost: z
    .string()
    .regex(/^\d{1,14}\.\d{2}$/)
    .optional(),
  payableCost: z
    .string()
    .regex(/^\d{1,14}\.\d{2}$/)
    .optional(),
});
const claimSchema = identitySchema.extend({ mappingId: id, destinationReservationId: id });
const reservationSchema = identitySchema.extend({ mappingId: id, sourceClaimId: id.optional() });

type ReservationContext = Awaited<ReturnType<typeof lockFactorySource>> & {
  input: z.infer<typeof reserveFactorySackSchema>;
  identity: z.infer<typeof identitySchema>;
  key: string;
};
function verifyReservationTerms(
  source: Awaited<ReturnType<typeof readFactorySackSourceTx>>,
  input: z.infer<typeof reserveFactorySackSchema>
) {
  if (
    source.customerId !== input.customerId ||
    source.revision !== input.expectedRevision ||
    source.sourceFingerprint !== input.expectedSourceFingerprint
  ) {
    throw new Error("Factory customer or posted dispatch source changed");
  }

  verifyReviewedCharges(source, input);
}

function verifyReviewedCharges(
  source: Awaited<ReturnType<typeof readFactorySackSourceTx>>,
  input: z.infer<typeof reserveFactorySackSchema>
) {
  if (
    (source.billableChargeCost !== "0.00" || source.discountCost !== "0.00") &&
    input.expectedPayableCost === undefined
  )
    throw Error("Review the allocated Factory payable before reserving this charged sack");
  if ((input.expectedOrderChargeFingerprint ?? null) !== source.orderChargeFingerprint)
    throw Error("Order charge evidence changed; review the finalized order charges before reserving");
  if (input.expectedPayableCost !== undefined && input.expectedPayableCost !== source.payableCost)
    throw Error("Factory sack payable changed; review the allocation again");
}

async function lockFactorySource(tx: DbTransaction, input: z.infer<typeof reserveFactorySackSchema>) {
  const request = await requireAuthorizedSackPairTx(tx, input);
  await validateSackPairOwnershipTx(tx, input);
  await requireSackReceivingLocationTx(tx, input.retailCompanyId, input.receivingLocationId);
  await lockSackReceiptNamespaceTx(tx, input.retailCompanyId);
  const mappingId = await loadFactoryRetailSackPairTx(tx, input);
  await assertTransactionCompanyScope(tx, input.factoryCompanyId);
  await assertHardenedFinancialSchemaTx(tx);
  const scope = {
    companyId: input.factoryCompanyId,
    orderId: input.orderId,
    dispatchId: input.dispatchId,
    userId: request.userId,
    username: request.userId,
  };
  // Locks the source order, physical dispatch and financial revision before
  // examining the source. Factory reversal and export use these same locks.
  const source = await readFactorySackSourceTx(tx, scope, input.baleId);
  verifyReservationTerms(source, input);
  if (await findTripPoExportTx(tx, scope, source.financialId)) {
    throw new Error("Dispatch was already exported for ERP PO import; reconcile before reserving a Retail sack");
  }
  return { request, source, mappingId };
}

function reservationIdentity(
  input: z.infer<typeof reserveFactorySackSchema>,
  source: Awaited<ReturnType<typeof readFactorySackSourceTx>>
) {
  return identitySchema.parse({
    factoryCompanyId: source.factoryCompanyId,
    retailCompanyId: input.retailCompanyId,
    customerId: source.customerId,
    supplierId: input.supplierId,
    receivingLocationId: input.receivingLocationId,
    orderId: source.orderId,
    dispatchId: source.dispatchId,
    financialId: source.financialId,
    revision: source.revision,
    baleId: source.baleId,
    baleReference: source.baleReference,
    sourceScanId: source.sourceScanId,
    sourceFingerprint: source.sourceFingerprint,
    goodsCost: source.goodsCost,
    baleType: source.productName.trim() || undefined,
    articleCode: source.articleCode.trim() || undefined,
    orderChargeCost: source.orderChargeCost,
    orderChargeFingerprint: source.orderChargeFingerprint ?? undefined,
    allocationVersion: source.allocationVersion,
    billableChargeCost: source.billableChargeCost,
    discountCost: source.discountCost,
    payableCost: source.payableCost,
  });
}

async function replayReservation(
  tx: DbTransaction,
  ctx: ReservationContext,
  prior: typeof retailStockOperations.$inferSelect
) {
  const { input, request, key, identity, mappingId } = ctx;
  if (prior.operationType !== FACTORY_RETAIL_CLAIM) throw new Error("Factory sack source key already used");
  const claim = claimSchema.parse(prior.metadata);
  assertSackSourceReplay(claim, identity);
  if (claim.mappingId !== mappingId) throw new Error("Factory counterparty mapping changed");
  await assertTransactionCompanyScope(tx, input.retailCompanyId);
  const [destination] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, input.retailCompanyId),
        eq(retailStockOperations.id, claim.destinationReservationId),
        eq(retailStockOperations.idempotencyKey, key),
        eq(retailStockOperations.operationType, RETAIL_SOURCE_RESERVATION)
      )
    )
    .limit(1)
    .for("update");
  if (!destination) throw new Error("Reciprocal Retail reservation is missing; reconcile source claim");
  const reciprocal = reservationSchema.parse(destination.metadata);
  assertSackSourceReplay(reciprocal, identity);
  if (reciprocal.sourceClaimId !== prior.id || reciprocal.mappingId !== mappingId) {
    throw new Error("Reciprocal Retail reservation does not match source claim");
  }
  await assertTransactionCompanyScope(tx, request.companyId);
  return {
    ...identity,
    mappingId,
    sourceClaimId: prior.id,
    destinationReservationId: destination.id,
    replayed: true,
  };
}

async function saveReservation(tx: DbTransaction, ctx: ReservationContext) {
  const { input, request, key, identity, mappingId, source } = ctx;
  // Destination reservation stays distinct from a pending financial receipt.
  // A later phase consumes it in the same transaction as the one payable.
  await assertTransactionCompanyScope(tx, input.retailCompanyId);
  await assertSackReferenceUnclaimedTx(tx, input.retailCompanyId, source.baleReference, "reserve", source);
  const [destination] = await tx
    .insert(retailStockOperations)
    .values({
      companyId: input.retailCompanyId,
      operationType: RETAIL_SOURCE_RESERVATION,
      idempotencyKey: key,
      referenceId: source.baleReference,
      createdBy: request.userId,
      metadata: { ...identity, mappingId },
    })
    .returning({ id: retailStockOperations.id });
  if (!destination) throw new Error("Retail reservation was not created");
  await assertTransactionCompanyScope(tx, input.factoryCompanyId);
  const [claim] = await tx
    .insert(retailStockOperations)
    .values({
      companyId: input.factoryCompanyId,
      operationType: FACTORY_RETAIL_CLAIM,
      idempotencyKey: key,
      referenceId: String(source.financialId),
      createdBy: request.userId,
      metadata: { ...identity, mappingId, destinationReservationId: destination.id },
    })
    .returning({ id: retailStockOperations.id });
  if (!claim) throw new Error("Factory source claim was not created");
  await assertTransactionCompanyScope(tx, input.retailCompanyId);
  await tx
    .update(retailStockOperations)
    .set({ metadata: { ...identity, mappingId, sourceClaimId: claim.id } })
    .where(
      and(eq(retailStockOperations.companyId, input.retailCompanyId), eq(retailStockOperations.id, destination.id))
    );
  await assertTransactionCompanyScope(tx, request.companyId);
  return { ...identity, mappingId, sourceClaimId: claim.id, destinationReservationId: destination.id, replayed: false };
}

export async function reserveFactorySackSourceTx(tx: DbTransaction, raw: unknown) {
  const input = reserveFactorySackSchema.parse(raw);

  const { request, source, mappingId } = await lockFactorySource(tx, input);
  const identity = reservationIdentity(input, source);
  const key = retailSackSourceKey(source.factoryCompanyId, source.baleId);
  // A claim is keyed by immutable physical bale, NOT by target company or
  // revision; the unique index serializes competing destinations.
  const [prior] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(eq(retailStockOperations.companyId, input.factoryCompanyId), eq(retailStockOperations.idempotencyKey, key))
    )
    .limit(1)
    .for("update");

  const ctx = { input, request, source, mappingId, identity, key };
  if (prior) return replayReservation(tx, ctx, prior);
  return saveReservation(tx, ctx);
}
