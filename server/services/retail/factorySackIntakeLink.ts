import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { companies, userCompanyRoles } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { assertHardenedFinancialSchemaTx } from "../factory/assertHardenedFinancialSchemaTx";
import { requireAuthorizedSackPairTx, registerFactoryRetailSackPairTx } from "./retail-sack-custody/factoryRetailSackPair";
import { reserveFactorySackSchema, reserveFactorySackSourceTx } from "./retail-sack-custody/reserveFactorySackSourceTx";
import { readFactorySackSourceTx } from "./retail-sack-custody/readFactorySackSourceTx";
import { lockSackReceiptNamespaceTx } from "./retail-sack-custody/retailSackReceiptReferenceGuard";

export const findFactorySackSchema = z.strictObject({
  factoryCompanyId: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  reference: z.string().trim().min(1).max(191),
});
export const linkFactorySackSchema = reserveFactorySackSchema.omit({ retailCompanyId: true }).extend({
  confirmCounterparty: z.literal(true),
});

async function authorizeFactoryIntakeTx(tx: DbTransaction, retailCompanyId: number, factoryCompanyId: number) {
  const request = await requireAuthorizedSackPairTx(tx, { retailCompanyId, factoryCompanyId });
  await assertTransactionCompanyScope(tx, factoryCompanyId);
  const [factory] = await tx
    .select()
    .from(companies)
    .where(and(eq(companies.id, factoryCompanyId), eq(companies.active, true)))
    .limit(1);
  const [member] = await tx
    .select({ assignedLocationId: userCompanyRoles.assignedLocationId })
    .from(userCompanyRoles)
    .where(and(eq(userCompanyRoles.companyId, factoryCompanyId), eq(userCompanyRoles.userId, request.userId)))
    .limit(1);
  if (
    !factory ||
    !["factory", "factory_v2"].includes(factory.companyType) ||
    factory.baseCurrency !== "USD" ||
    !member ||
    member.assignedLocationId !== null
  )
    throw new Error("Unrestricted Factory administrator access is required");
  await assertHardenedFinancialSchemaTx(tx);
  return request;
}

/** Search by the exact physical bale reference, never a product name. Results
 * are candidates only; reservation rechecks the complete immutable source. */
export async function findFactorySackCandidates(retailCompanyId: number, raw: unknown) {
  const input = findFactorySackSchema.parse(raw);
  return db.transaction(async (tx) => {
    const request = await authorizeFactoryIntakeTx(tx, retailCompanyId, input.factoryCompanyId);
    const rows = resultRows(
      await tx.execute(sql`
      SELECT b.bale_id AS "baleId", b.bale_reference AS "baleReference",
             b.article_code AS "articleCode", b.product_name AS "productName",
             b.line_total::text AS "goodsCost", f.order_id AS "orderId",
             f.dispatch_id AS "dispatchId", f.id AS "financialId",
             f.snapshot_revision AS "revision", f.source_fingerprint AS "sourceFingerprint",
             o.customer_id AS "customerId", c.legal_name AS "customerName"
      FROM factory_dispatch_trip_financial_bales b
      JOIN factory_dispatch_trip_financials f ON f.id=b.financial_id AND f.company_id=b.company_id
        AND f.order_id=b.order_id AND f.dispatch_id=b.dispatch_id AND f.snapshot_revision=b.snapshot_revision
      JOIN customer_orders o ON o.id=f.order_id AND o.company_id=f.company_id AND o.deleted_at IS NULL
      JOIN customers c ON c.id=o.customer_id AND c.company_id=f.company_id AND c.active AND c.deleted_at IS NULL
      JOIN factory_loading_dispatches d ON d.id=f.dispatch_id AND d.company_id=f.company_id AND d.order_id=f.order_id
      WHERE b.company_id=${input.factoryCompanyId} AND lower(trim(b.bale_reference))=lower(${input.reference})
        AND f.status IN ('POSTED','CONSOLIDATED') AND d.status='CLOSED' AND f.currency='USD'
        AND NOT EXISTS (SELECT 1 FROM factory_dispatch_trip_exports e WHERE e.company_id=f.company_id AND e.financial_id=f.id)
        AND NOT EXISTS (SELECT 1 FROM retail_stock_operations credit WHERE credit.company_id=f.company_id
          AND credit.operation_type='sack_combined_trip_credit' AND credit.reference_id=f.id::text)
        AND NOT EXISTS (SELECT 1 FROM retail_stock_operations r WHERE r.company_id=b.company_id
          AND r.idempotency_key='retail-sack-source:'||b.company_id::text||':'||b.bale_id::text)
      ORDER BY f.id,b.bale_id LIMIT 20
    `)
    );
    const candidates = [];
    for (const row of rows) {
      const scope = {
        companyId: input.factoryCompanyId,
        orderId: Number(row.orderId),
        dispatchId: Number(row.dispatchId),
        userId: request.userId,
        username: request.userId,
      };
      // Read-only preview. Reservation repeats this calculation under source locks.
      const source = await readFactorySackSourceTx(tx, scope, Number(row.baleId), false);
      if (
        source.sourceFingerprint !== row.sourceFingerprint ||
        source.financialId !== Number(row.financialId) ||
        source.revision !== Number(row.revision) ||
        source.customerId !== Number(row.customerId)
      )
        throw Error("Factory source changed during lookup; search again");
      candidates.push({ ...source, customerName: String(row.customerName) });
    }
    await assertTransactionCompanyScope(tx, request.companyId);
    return candidates;
  });
}

/** Operator explicitly approves the counterparty mapping. Reservation and
 * mapping persist together or neither does. No payable is posted here. */
export async function linkFactorySackForIntake(retailCompanyId: number, raw: unknown) {
  const input = linkFactorySackSchema.parse(raw);
  return db.transaction(async (tx) => {
    await authorizeFactoryIntakeTx(tx, retailCompanyId, input.factoryCompanyId);
    await lockSackReceiptNamespaceTx(tx, retailCompanyId);
    const pair = {
      factoryCompanyId: input.factoryCompanyId,
      retailCompanyId,
      customerId: input.customerId,
      supplierId: input.supplierId,
    };
    await registerFactoryRetailSackPairTx(tx, pair);
    return reserveFactorySackSourceTx(tx, {
      ...pair,
      receivingLocationId: input.receivingLocationId,
      orderId: input.orderId,
      dispatchId: input.dispatchId,
      baleId: input.baleId,
      expectedRevision: input.expectedRevision,
      expectedSourceFingerprint: input.expectedSourceFingerprint,
      expectedPayableCost: input.expectedPayableCost,
      expectedOrderChargeFingerprint: input.expectedOrderChargeFingerprint,
    });
  });
}

/** Read-only comparison for commercial invoices. No reservation or new supplier charge. */
export async function findInvoiceProductionCosts(retailCompanyId: number, raw: unknown) {
  const { factoryCompanyId, reference, date } = findFactorySackSchema.extend({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }).parse(raw);
  return db.transaction(async (tx) => {
    await authorizeFactoryIntakeTx(tx, retailCompanyId, factoryCompanyId);
    const rows = resultRows(await tx.execute(sql`
      WITH matched AS (
        SELECT o.id, o.total_qty_bales, o.grand_total, o.subtotal_bales
        FROM customer_orders o
        JOIN customers c ON c.id=o.customer_id AND c.company_id=o.company_id
        JOIN companies r ON r.id=${retailCompanyId} AND lower(trim(r.name))=lower(trim(c.legal_name))
        WHERE o.company_id=${factoryCompanyId} AND o.invoice_number=${reference}
          AND o.order_date::date=${date}::date AND o.status='FINALIZED' AND o.deleted_at IS NULL
      ), costs AS (
        SELECT m.id, m.total_qty_bales, m.grand_total, m.subtotal_bales, cb.article_code, cb.bale_reference,
          CASE WHEN b.total_cost > 0 THEN b.total_cost
               WHEN coalesce(b.total_cost,0)=0 AND p.production_price > 0 THEN p.production_price END AS cost,
          coalesce(b.total_cost,0)=0 AS fallback
        FROM matched m
        JOIN customer_order_bales cb ON cb.order_id=m.id
        JOIN factory_bales b ON b.id=cb.bale_id AND b.company_id=${factoryCompanyId}
          AND b.article_code=cb.article_code AND b.deleted_at IS NULL
        LEFT JOIN factory_bale_products p ON p.id=b.product_id AND p.company_id=b.company_id
          AND p.article_code=cb.article_code AND p.deleted_at IS NULL
        WHERE (SELECT count(*) FROM matched)=1
      )
      SELECT article_code AS article, bale_reference AS barcode, cost::text AS amount, fallback,
        total_qty_bales AS quantity, grand_total AS total, (grand_total - subtotal_bales) AS charges
      FROM costs
    `));
    await assertTransactionCompanyScope(tx, retailCompanyId);
    return rows.length === Number(rows[0]?.quantity) ? rows : [];
  });
}
