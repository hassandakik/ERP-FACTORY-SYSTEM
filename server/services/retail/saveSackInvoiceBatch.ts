import { createHash } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { retailStockOperations } from "@shared/schema";
import {
  allocateSackInvoiceCents,
  MAX_INVOICE_SACKS,
  MAX_SACK_INVOICE_CENTS,
} from "@shared/retailSackInvoiceAllocation";
import { db } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { lockSackReceiptNamespaceTx } from "./retail-sack-custody/retailSackReceiptReferenceGuard";
import { sackIntakeDraftSchema, saveSackIntakeDraftTx } from "./retailSackIntakeDraft";

import { confirmSackIntakeTx } from "./confirm-sack-intake/confirmSackIntake";

const cents = z.number().int().min(0).max(MAX_SACK_INVOICE_CENTS);
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const sackInvoiceBatchSchema = z.strictObject({
  sourceType: z.literal("external_invoice"),
  idempotencyKey: z.string().trim().min(12).max(191),
  supplierId: id,
  locationId: id,
  invoiceReference: z.string().trim().min(1).max(100),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  subtotalCents: cents,
  chargesCents: z.number().int().min(-MAX_SACK_INVOICE_CENTS).max(MAX_SACK_INVOICE_CENTS),
  totalCents: cents,
  sacks: z
    .array(
      z.strictObject({
        sackReference: z
          .string()
          .trim()
          .min(1)
          .max(100)
          .refine((value) => !/^SACK-ID-/i.test(value), "Reserved sack reference"),
        name: z.string().trim().min(1).max(240),
        articleCode: z.string().trim().min(1).max(191),
        goodsCostCents: cents,
      })
    )
    .min(1)
    .max(MAX_INVOICE_SACKS),
});
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function saveSackInvoiceBatch(companyId: number, userId: string, raw: unknown) {
  const input = sackInvoiceBatchSchema.parse(raw);
  const refs = input.sacks.map((sack) => sack.sackReference.toLowerCase());
  if (new Set(refs).size !== refs.length) throw Error("Every physical sack must have a different barcode");
  const goods = input.sacks.map((sack) => sack.goodsCostCents);
  const allocated = allocateSackInvoiceCents(goods, input.chargesCents);
  if (
    goods.reduce((sum, value) => sum + value, 0) !== input.subtotalCents ||
    allocated.reduce((sum, value) => sum + value, 0) !== input.totalCents
  )
    throw Error("Sack invoice amounts do not reconcile");
  const batchId = hash(input.idempotencyKey);
  const fingerprint = hash(JSON.stringify(input));

  return db.transaction(async (tx) => {
    await assertTransactionCompanyScope(tx, companyId);
    await lockSackReceiptNamespaceTx(tx, companyId);
    const records = await tx
      .select({ id: retailStockOperations.id, metadata: retailStockOperations.metadata })
      .from(retailStockOperations)
      .where(
        and(
          eq(retailStockOperations.companyId, companyId),
          inArray(retailStockOperations.operationType, ["sack_intake_draft", "pending_sack"]),
          sql`${retailStockOperations.metadata}->>'invoiceBatchId' = ${batchId}`
        )
      );
    if (records.length) {
      if (
        records.length !== input.sacks.length ||
        records.some((record) => record.metadata.invoiceBatchFingerprint !== fingerprint)
      )
        throw Error("Request already used for a different sack invoice; reopen Sack Management");
      const sorted = records.sort(
        (a, b) => Number(a.metadata.invoiceBatchIndex) - Number(b.metadata.invoiceBatchIndex)
      );
      return {
        operationId: sorted[0].id,
        operationIds: sorted.map((row) => row.id),
        count: sorted.length,
        replayed: true,
      };
    }

    // Reserve the invoice as one group before saving any drafts. Unrelated
    // ordinary receipts, prior drafts, and prior batches cannot claim it again.
    const [duplicate] = await tx
      .select({ id: retailStockOperations.id })
      .from(retailStockOperations)
      .where(
        and(
          eq(retailStockOperations.companyId, companyId),
          inArray(retailStockOperations.operationType, ["sack_intake_draft", "pending_sack", "supplier_purchase"]),
          sql`COALESCE(${retailStockOperations.metadata}->>'status', '') <> 'discarded'`,
          sql`${retailStockOperations.metadata}->>'supplierId' = ${String(input.supplierId)}`,
          sql`(lower(trim(${retailStockOperations.metadata}->>'invoiceReference')) = lower(${input.invoiceReference})
          OR (${retailStockOperations.operationType} <> 'sack_intake_draft' AND lower(trim(${retailStockOperations.referenceId})) = lower(${input.invoiceReference})))`
        )
      )
      .limit(1);
    if (duplicate) throw Error("Supplier invoice already has an intake or receipt; open the existing sacks");

    const operationIds: number[] = [];
    for (const [index, sack] of input.sacks.entries()) {
      const draft = sackIntakeDraftSchema.parse({
        sourceType: "external",
        idempotencyKey: "sack-invoice-" + batchId + "-" + (index + 1),
        supplierId: input.supplierId,
        locationId: input.locationId,
        invoiceReference: input.invoiceReference,
        invoiceDate: input.invoiceDate,
        currency: "USD",
        exchangeRate: "1",
        sackReference: sack.sackReference,
        baleType: sack.name,
        articleCode: sack.articleCode,
        totalCost: (allocated[index] / 100).toFixed(2),
      });
      const result = await saveSackIntakeDraftTx(tx, companyId, userId, draft, {
        invoiceBatchId: batchId,
        invoiceBatchFingerprint: fingerprint,
        invoiceBatchIndex: index + 1,
        invoiceBatchSize: input.sacks.length,
        invoiceBatchTotalCents: input.totalCents,
      });
      if (result.replayed) throw Error("Sack invoice draft identity already exists");
      operationIds.push(result.operationId);
    }
    // No contents or sellable stock are submitted here. The original receipt
    // engine posts pending inventory and the supplier credit in this same
    // transaction, so the batch is never left partly posted.
    for (const operationId of operationIds) {
      await confirmSackIntakeTx(
        tx,
        companyId,
        operationId,
        { userId },
        {
          expectedVersion: 0,
          confirmNewPayable: true,
        }
      );
    }
    return { operationId: operationIds[0], operationIds, count: operationIds.length, replayed: false };
  });
}
