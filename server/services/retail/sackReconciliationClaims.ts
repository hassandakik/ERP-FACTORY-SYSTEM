// Extracted from ./readFactorySackTripReconciliation.ts
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { retailStockOperations } from "@shared/schema";
import { type DbTransaction } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import {
  requireAuthorizedSackPairTx,
  validateSackPairOwnershipTx,
  loadFactoryRetailSackPairTx,
  factoryRetailPairSchema,
} from "./retail-sack-custody/factoryRetailSackPair";
import { lockSackReceiptNamespaceTx } from "./retail-sack-custody/retailSackReceiptReferenceGuard";
import { readFactorySackSourceTx } from "./retail-sack-custody/readFactorySackSourceTx";
import { loadPostedTripPoSourceTx } from "../../routes/factory/customer-orders/loadingDispatchPoExportData";
import { readFactorySackAllocationsTx } from "./retail-sack-custody/readFactorySackOrderChargesTx";
import { resultRows } from "../../lib/queryResult";

export const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const amount = z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/);
export const factorySackTripReconciliationSchema = factoryRetailPairSchema.extend({ orderId: id, dispatchId: id });
const claimSchema = z.object({
  factoryCompanyId: id,
  retailCompanyId: id,
  customerId: id,
  supplierId: id,
  receivingLocationId: id,
  orderId: id,
  dispatchId: id,
  financialId: id,
  revision: id,
  baleId: id,
  baleReference: z.string().min(1),
  sourceFingerprint: z.string(),
  sourceScanId: z.string(),
  goodsCost: amount,
  payableCost: amount.optional(),
  billableChargeCost: amount.optional(),
  discountCost: amount.optional(),
  orderChargeFingerprint: z.string().nullable().optional(),
  mappingId: id,
  destinationReservationId: id,
});
export const receiptSchema = z.object({
  receiptKind: z.literal("factory"),
  status: z.enum(["pending", "submitted", "awaiting_receipt"]),
  accountingStatus: z.literal("posted"),
  reservationId: id,
  factoryCompanyId: id,
  supplierId: id,
  locationId: id,
  baleId: id,
  financialId: id,
  revision: id,
  sourceFingerprint: z.string(),
  sackReference: z.string(),
  baseTotal: amount,
  voucherId: id.nullable(),
  pendingAccountId: id.nullable(),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export type TripInput = z.infer<typeof factorySackTripReconciliationSchema>;
type Source = Awaited<ReturnType<typeof loadPostedTripPoSourceTx>>;
export type Claim = z.infer<typeof claimSchema>;
export type Receipt = z.infer<typeof receiptSchema>;
export type Trip = { tx: DbTransaction; input: TripInput; source: Source; mappingId: number };
export type Row = typeof retailStockOperations.$inferSelect;
export async function readReconciliationSource(tx: DbTransaction, input: TripInput) {
  const request = await requireAuthorizedSackPairTx(tx, input, ["fld_cost_price", "mod_accounting"]);
  await validateSackPairOwnershipTx(tx, input);
  await lockSackReceiptNamespaceTx(tx, input.retailCompanyId);
  const mappingId = await loadFactoryRetailSackPairTx(tx, input);
  await assertTransactionCompanyScope(tx, input.factoryCompanyId);
  const scope = {
    companyId: input.factoryCompanyId,
    orderId: input.orderId,
    dispatchId: input.dispatchId,
    userId: request.userId,
    username: request.userId,
  };
  const source = await loadPostedTripPoSourceTx(tx, scope, true);
  const { lines: allocations, expectedReceivable } = await readFactorySackAllocationsTx(tx, scope, source);
  const verified = await readFactorySackSourceTx(tx, scope, allocations[0].baleId);
  if (verified.customerId !== input.customerId) throw Error("Factory trip belongs to another customer");
  const frozen = resultRows(
    await tx.execute(sql`
      SELECT bale_id AS "baleId",bale_reference AS "reference",source_scan_id::text AS "scanId"
      FROM factory_dispatch_trip_financial_bales
      WHERE company_id=${input.factoryCompanyId} AND financial_id=${source.financialId}
        AND order_id=${input.orderId} AND dispatch_id=${input.dispatchId} AND snapshot_revision=${source.revision}
   `)
  );
  const physical = new Map(frozen.map((row) => [Number(row.baleId), row]));
  if (physical.size !== allocations.length || frozen.length !== physical.size)
    throw Error("Frozen physical trip membership does not reconcile");
  return { tx, input, source, mappingId, physical, allocations, expectedReceivable, request };
}

function matchesPartyAndTrip(claim: Claim, input: TripInput, source: Source) {
  const party = ["factoryCompanyId", "retailCompanyId", "customerId", "supplierId", "orderId", "dispatchId"] as const;
  const posting = ["financialId", "revision", "sourceFingerprint"] as const;
  return party.every((key) => claim[key] === input[key]) && posting.every((key) => claim[key] === source[key]);
}

export async function readClaims({
  tx,
  input,
  source,
  mappingId,
  physical,
  allocations,
}: Awaited<ReturnType<typeof readReconciliationSource>>) {
  const claims = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, input.factoryCompanyId),
        eq(retailStockOperations.operationType, "sack_factory_claim"),
        eq(retailStockOperations.referenceId, String(source.financialId))
      )
    )
    .orderBy(retailStockOperations.id)
    .for("update");
  const byBale = new Map<number, { id: number; claim: z.infer<typeof claimSchema> }>();
  for (const record of claims) {
    const claim = claimSchema.parse(record.metadata);
    const bale = physical.get(claim.baleId);
    if (
      !bale ||
      bale.reference !== claim.baleReference ||
      bale.scanId !== claim.sourceScanId ||
      !matchesPartyAndTrip(claim, input, source) ||
      claim.mappingId !== mappingId ||
      !allocations.some((line) => line.baleId === claim.baleId) ||
      byBale.has(claim.baleId)
    )
      throw Error("Factory trip claim ownership or frozen identity does not reconcile");
    byBale.set(claim.baleId, { id: record.id, claim });
  }
  return byBale;
}
