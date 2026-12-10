import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { retailStockOperations } from "@shared/schema";
import type { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { MoneyDecimal } from "../../../lib/money";
import { resultRows } from "../../../lib/queryResult";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { readFactorySackSourceTx } from "../retail-sack-custody/readFactorySackSourceTx";
import { reserveFactorySackSourceTx } from "../retail-sack-custody/reserveFactorySackSourceTx";
import { verifiedRetiredFactorySack } from "../retail-sack-custody/verifiedRetiredFactorySack";
import type { SackIntakeForConfirmation as Intake } from "./confirmSackIntake";

type SupplierBalance = Pick<typeof companyScopedSuppliers.$inferSelect, "openingBalance">;
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const reservationSchema = z.object({
  factoryCompanyId: id,
  retailCompanyId: id,
  customerId: id,
  supplierId: id,
  receivingLocationId: id,
  orderId: id,
  dispatchId: id,
  baleId: id,
  revision: id,
  financialId: id,
  sourceClaimId: id,
  sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  goodsCost: z.string(),
  baleReference: z.string().min(1),
  allocationVersion: z.literal(1).optional(),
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
type Reservation = z.infer<typeof reservationSchema>;
async function readFactoryReservation({ tx, companyId, meta, adopt, row }: Intake, supplier: SupplierBalance) {
  if (!meta.reservationId || !meta.factoryCompanyId) throw new Error("Missing Factory reservation");
  // The frozen dispatch is USD. A changed draft must never convert its
  // goods price as though it were a foreign-currency supplier invoice.
  if (meta.currency !== "USD" || !new MoneyDecimal(meta.exchangeRate).eq(1))
    throw new Error("Factory sack currency and rate must match the posted USD source");
  // Opening balances have no physical receipt allocation. Even a credit
  // with no current vouchers can already contain the dispatched goods.
  if (!adopt && !new MoneyDecimal(supplier.openingBalance ?? "0").isZero())
    throw new Error("Supplier opening balance requires source reconciliation before Factory sack confirmation");
  const [reservation] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, meta.reservationId),
        eq(retailStockOperations.operationType, "sack_source_reservation")
      )
    )
    .limit(1);
  const draftProof = createHash("sha256")
    .update(
      JSON.stringify({
        sourceType: "factory",
        idempotencyKey: row.idempotencyKey,
        reservationId: meta.reservationId,
      })
    )
    .digest("hex");
  if (row.metadata.fingerprint !== draftProof)
    throw Error("Original intake request is not bound to this Factory reservation");
  if (!reservation) throw new Error("Factory reservation not found");
  const source = reservationSchema.parse(reservation.metadata);
  return { source, reservationId: reservation.id };
}

function assertReservationIdentity(source: Reservation, companyId: number, meta: Intake["meta"]) {
  const sharedFields = [
    "factoryCompanyId",
    "supplierId",
    "baleId",
    "financialId",
    "revision",
    "sourceFingerprint",
    "orderId",
    "dispatchId",
    "sourceClaimId",
  ] as const;
  const matches = sharedFields.every((field) => source[field] === meta[field]);
  if (
    !matches ||
    source.retailCompanyId !== companyId ||
    source.receivingLocationId !== meta.locationId ||
    source.baleReference !== meta.sackReference ||
    !new MoneyDecimal(source.payableCost ?? source.goodsCost).eq(meta.totalCost)
  ) {
    throw new Error("Factory reservation and intake do not reconcile");
  }
}

async function verifyFactoryClaim({ tx, companyId }: Intake, source: Reservation, reservationId: number) {
  const proof = await reserveFactorySackSourceTx(tx, {
    factoryCompanyId: source.factoryCompanyId,
    retailCompanyId: companyId,
    customerId: source.customerId,
    supplierId: source.supplierId,
    receivingLocationId: source.receivingLocationId,
    orderId: source.orderId,
    dispatchId: source.dispatchId,
    baleId: source.baleId,
    expectedRevision: source.revision,
    expectedSourceFingerprint: source.sourceFingerprint,
    expectedPayableCost: source.payableCost ?? source.goodsCost,
    expectedOrderChargeFingerprint: source.orderChargeFingerprint,
  });
  if (
    !proof.replayed ||
    proof.destinationReservationId !== reservationId ||
    proof.sourceClaimId !== source.sourceClaimId
  ) {
    throw new Error("Factory source claim changed");
  }
}

async function verifyFactoryCharges({ tx, companyId, meta, actor }: Intake, source: Reservation) {
  await assertTransactionCompanyScope(tx, source.factoryCompanyId);
  const dispatch = await readFactorySackSourceTx(
    tx,
    {
      companyId: source.factoryCompanyId,
      orderId: source.orderId,
      dispatchId: source.dispatchId,
      userId: actor.userId,
      username: actor.username ?? actor.userId,
    },
    source.baleId
  );
  if (
    dispatch.payableCost !== (source.payableCost ?? source.goodsCost) ||
    dispatch.billableChargeCost !== (source.billableChargeCost ?? "0.00") ||
    dispatch.discountCost !== (source.discountCost ?? "0.00") ||
    !new MoneyDecimal(dispatch.payableCost).eq(meta.totalCost)
  ) {
    throw new Error("Factory charge allocation differs from the reviewed reservation; reconcile before confirmation");
  }
  await assertTransactionCompanyScope(tx, companyId);
}

async function assertSupplierCreditsLinked({ tx, companyId, meta, adopt }: Intake) {
  // Historical supplier credits without durable source evidence might already
  // include this bale. Do not guess from amounts or names. Only existing
  // source-bound Factory sack credits are distinguishable automatically.
  const [unlinked] = adopt
    ? []
    : resultRows(
        await tx.execute(sql`
        SELECT v.id FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id=v.id
        WHERE v.company_id=${companyId} AND ve.company_id=${companyId}
          AND ve.supplier_id=${meta.supplierId}
          AND v.deleted_at IS NULL AND COALESCE(v.optional,FALSE)=FALSE
          AND COALESCE(ve.credit_amount,0)>0
          AND NOT EXISTS(SELECT 1 FROM retail_stock_operations old_receipt WHERE old_receipt.company_id=${companyId}
            AND old_receipt.metadata->>'voucherId'=v.id::text AND old_receipt.metadata->>'supplierId'=ve.supplier_id::text
            AND ${verifiedRetiredFactorySack(companyId, sql`old_receipt.id`)} )
          AND NOT EXISTS (
            SELECT 1 FROM retail_stock_operations r
            JOIN retail_stock_operations reservation ON reservation.company_id=r.company_id
              AND reservation.operation_type='sack_source_reservation'
              AND reservation.id::text=r.metadata->>'reservationId'
            JOIN accounting_posting_requests p ON p.company_id=r.company_id
              AND p.voucher_id=v.id
              AND p.source_type='retail-pending-sack'
              AND p.source_id=r.id::text
              AND p.idempotency_key='retail-pending-sack:'||r.company_id::text||':'||r.id::text
            WHERE r.company_id=${companyId}
              AND ((r.operation_type='pending_sack' AND r.metadata->>'status' IN ('pending','submitted'))
                OR (r.operation_type='sack_intake_draft' AND r.metadata->>'status'='awaiting_receipt'))
              AND r.metadata->>'receiptKind'='factory'
              AND r.metadata->>'accountingStatus'='posted'
              AND r.metadata->>'voucherId'=v.id::text
              AND r.metadata->>'supplierId'=ve.supplier_id::text
              AND reservation.metadata->>'supplierId'=ve.supplier_id::text
              AND reservation.metadata->>'retailCompanyId'=r.company_id::text
              AND reservation.metadata->>'factoryCompanyId'=r.metadata->>'factoryCompanyId'
              AND reservation.metadata->>'baleReference'=r.metadata->>'sackReference'
              AND reservation.metadata->>'sourceClaimId' IS NOT NULL
              AND reservation.metadata->>'sourceFingerprint' ~ '^[a-f0-9]{64}$'
              AND v.voucher_number='RETAIL-SACK-'||r.id::text
              AND v.source_module='Retail' AND v.voucher_type='Journal'
              AND v.posted_by_engine=TRUE AND v.reversal_of_voucher_id IS NULL
          )
          AND NOT EXISTS (
            SELECT 1 FROM retail_stock_operations reversal
            JOIN retail_stock_operations payment ON payment.company_id=reversal.company_id
              AND payment.operation_type='sack_cash_payment' AND payment.id::text=reversal.metadata->>'paymentId'
            JOIN accounting_posting_requests apr ON apr.company_id=v.company_id AND apr.voucher_id=v.id
              AND apr.source_type='sack-cash-retail-reversal' AND apr.source_id=payment.id::text
              AND apr.idempotency_key=apr.source_type||':'||apr.source_id
            WHERE reversal.company_id=v.company_id AND reversal.operation_type='sack_cash_reversal'
              AND payment.metadata->>'retailCompanyId'=v.company_id::text AND reversal.metadata->>'retailCompanyId'=v.company_id::text
              AND reversal.metadata->>'factoryCompanyId'=payment.metadata->>'factoryCompanyId'
              AND reversal.metadata->>'supplierId'=ve.supplier_id::text AND payment.metadata->>'supplierId'=ve.supplier_id::text
              AND reversal.metadata->>'retailVoucherId'=v.id::text AND payment.metadata->>'retailVoucherId'=v.reversal_of_voucher_id::text
              AND v.voucher_number='RETAIL-SACK-CASH-RR-'||payment.id::text AND v.source_module='Retail' AND v.posted_by_engine=TRUE
          )
          LIMIT 1
      `)
      );
  if (unlinked)
    throw new Error(
      "Existing supplier credit requires source reconciliation before a new Factory payable can be posted"
    );
}

export async function verifiedFactoryInvoiceReference(intake: Intake, supplier: SupplierBalance) {
  const { companyId, meta } = intake;
  const { source, reservationId } = await readFactoryReservation(intake, supplier);
  assertReservationIdentity(source, companyId, meta);
  await verifyFactoryClaim(intake, source, reservationId);
  await verifyFactoryCharges(intake, source);
  const invoiceReference = `FACTORY-SACK-${source.factoryCompanyId}-${source.baleId}`;
  await assertSupplierCreditsLinked(intake);
  return invoiceReference;
}
