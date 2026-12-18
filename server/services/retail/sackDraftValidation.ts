// Extracted from ./retailSackIntakeDraft.ts
import { retiredFactorySackExclusion } from "./retail-sack-custody/verifiedRetiredFactorySack";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { locations, retailStockOperations } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { type DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { pendingSackReceiptSchema } from "./retail-sack-custody/retailPendingSackService";
import { normalizeCurrencyCode, validateHistoricalRate } from "../accounting/currencyAmounts";

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const externalDraft = pendingSackReceiptSchema.extend({ sourceType: z.literal("external") });
const factoryDraft = z.strictObject({
  sourceType: z.literal("factory"),
  idempotencyKey: z.string().trim().min(12).max(191),
  reservationId: id,
});
export const sackIntakeDraftSchema = z.discriminatedUnion("sourceType", [externalDraft, factoryDraft]);

const reservationSchema = z.object({
  factoryCompanyId: id,
  retailCompanyId: id,
  supplierId: id,
  baleType: z.string().optional(),
  articleCode: z.string().optional(),
  receivingLocationId: id,
  sourceClaimId: id,
  baleReference: z.string().min(1),
  goodsCost: z.string().regex(/^\d{1,18}\.\d{2}$/),
  sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  orderId: id,
  dispatchId: id,
  baleId: id,
  financialId: id,
  revision: id,
  allocationVersion: z.literal(1).optional(),
  orderChargeCost: z.string().optional(),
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
export type DraftScope = { tx: DbTransaction; companyId: number };
export type DraftInput = z.infer<typeof sackIntakeDraftSchema>;
export type Receipt = Record<string, unknown>;

export async function factoryDraftReceipt({ tx, companyId }: DraftScope, input: z.infer<typeof factoryDraft>) {
  const [source] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, input.reservationId),
        eq(retailStockOperations.operationType, "sack_source_reservation")
      )
    )
    .limit(1)
    .for("update");
  if (!source) throw new Error("Factory reservation not found");
  const meta = source.metadata;
  const parsed = reservationSchema.parse(meta);
  if (parsed.retailCompanyId !== companyId || parsed.factoryCompanyId === companyId) {
    throw new Error("Factory reservation company mismatch");
  }
  const [used] = await tx
    .select({ id: retailStockOperations.id })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        sql`${retailStockOperations.operationType} IN ('sack_intake_draft','pending_sack')`,
        sql`COALESCE(${retailStockOperations.metadata}->>'status','') <> 'discarded'`,
        sql`${retailStockOperations.metadata}->>'reservationId' = ${String(source.id)}`
      )
    )
    .limit(1);
  if (used) throw new Error("Factory reservation already has a sack intake");
  return {
    ...parsed,
    reservationId: source.id,
    supplierId: parsed.supplierId,
    locationId: parsed.receivingLocationId,
    sackReference: parsed.baleReference,
    totalCost: parsed.payableCost ?? parsed.goodsCost,
    currency: "USD",
    exchangeRate: "1",
    invoiceDate: await companyBusinessDate(companyId, tx),
    invoiceReference: "",
  };
}

export async function externalDraftReceipt({ tx, companyId }: DraftScope, input: z.infer<typeof externalDraft>) {
  const date = new Date(input.invoiceDate + "T00:00:00Z");
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== input.invoiceDate ||
    input.invoiceDate > (await companyBusinessDate(companyId, tx))
  )
    throw new Error("Invalid receipt date");
  if (!new MoneyDecimal(input.totalCost).isFinite()) throw new Error("Invalid sack cost");
  const currency = normalizeCurrencyCode(input.currency);
  const rate =
    currency === "USD" ? new MoneyDecimal(1) : validateHistoricalRate(input.exchangeRate, "Sack receipt exchange rate");
  if (!rate.isFinite() || rate.lte(0) || rate.gte("100000000000000") || rate.toDecimalPlaces(6).isZero())
    throw new Error("Invalid receipt exchange rate");
  return {
    supplierId: input.supplierId,
    locationId: input.locationId,
    baleType: input.baleType,
    articleCode: input.articleCode,
    sackReference: input.sackReference,
    invoiceReference: input.invoiceReference,
    invoiceDate: input.invoiceDate,
    totalCost: input.totalCost,
    currency,
    exchangeRate: rate.toFixed(6),
  };
}

export async function verifyDraftParties({ tx, companyId }: DraftScope, receipt: Receipt) {
  const [supplier] = await tx
    .select({ id: companyScopedSuppliers.id })
    .from(companyScopedSuppliers)
    .where(
      and(
        eq(companyScopedSuppliers.companyId, companyId),
        eq(companyScopedSuppliers.id, Number(receipt.supplierId)),
        eq(companyScopedSuppliers.active, true),
        isNull(companyScopedSuppliers.deletedAt)
      )
    )
    .limit(1);
  const [location] = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(
      and(
        eq(locations.companyId, companyId),
        eq(locations.id, Number(receipt.locationId)),
        eq(locations.active, true),
        isNull(locations.deletedAt)
      )
    )
    .limit(1);
  if (!supplier || !location) throw new Error("Supplier and receiving location must be active in this company");
}

export async function verifyDraftReference({ tx, companyId }: DraftScope, input: DraftInput, receipt: Receipt) {
  const reference = String(receipt.sackReference).trim();
  const [duplicate] = await tx
    .select({ id: retailStockOperations.id })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        sql`${retailStockOperations.operationType} IN ('sack_intake_draft','pending_sack','supplier_purchase')`,
        retiredFactorySackExclusion(
          companyId,
          input.sourceType === "factory"
            ? {
                factoryCompanyId: id.parse(receipt.factoryCompanyId),
                baleId: id.parse(receipt.baleId),
                financialId: id.parse(receipt.financialId),
                revision: id.parse(receipt.revision),
              }
            : undefined
        ),
        sql`COALESCE(${retailStockOperations.metadata}->>'status','') <> 'discarded'`,
        sql`lower(trim(${retailStockOperations.metadata}->>'sackReference')) = ${reference.toLowerCase()}`
      )
    )
    .limit(1);
  if (duplicate) throw new Error("Sack reference already has an intake or receipt");
  if (input.sourceType === "external") {
    const [reserved] = await tx
      .select({ id: retailStockOperations.id })
      .from(retailStockOperations)
      .where(
        and(
          eq(retailStockOperations.companyId, companyId),
          eq(retailStockOperations.operationType, "sack_source_reservation"),
          sql`lower(trim(${retailStockOperations.referenceId})) = ${reference.toLowerCase()}`
        )
      )
      .limit(1);
    if (reserved) throw new Error("Use the existing Factory reservation instead");
  }
  return reference;
}
