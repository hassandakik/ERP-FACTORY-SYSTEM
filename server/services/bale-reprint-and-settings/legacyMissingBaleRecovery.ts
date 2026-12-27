import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { db, type DbTransaction } from "../../db";
import { BaleStatusChangeRefusal } from "../factory/baleStatusPolicy";
import { writeAuditEvent } from "../audit/auditService";
import { factoryBales } from "@shared/schema";

type Executor = Pick<DbTransaction, "execute">;
type Evidence = {
  label_id: number;
  id: number;
  reference_number: string;
  article_code: string;
  product_id: number;
  weight: string;
  deleted_at: string;
  audit_id: number;
};

/** The old delete-everywhere path recorded status but not the original row.
 * A label without a matching deletion audit is NOT evidence of a stock bale. */
export async function findLegacyMissingBale(executor: Executor, companyId: number, id: number, reference?: string) {
  const result = await executor.execute<Evidence>(sql`
    SELECT l.id AS label_id, l.production_bale_id AS id, l.reference_number,
      l.article_code, l.product_id, l.approx_weight_kg::text AS weight,
      a.created_at::text AS deleted_at, a.id AS audit_id
    FROM bale_label_prints l
    JOIN LATERAL (
      SELECT id, created_at, action, changes, record_identifier
      FROM audit_log
      WHERE company_id = ${companyId} AND table_name='factory_bales'
        AND record_id=${id}
      ORDER BY created_at DESC, id DESC LIMIT 1
    ) a ON true
    WHERE l.company_id=${companyId} AND l.production_bale_id=${id}
      AND l.pieces=1 AND l.approx_weight_kg>0 AND l.product_id IS NOT NULL
      AND a.action='delete' AND a.changes->'status'->>'old'='IN_STOCK'
      AND a.changes->'status'->>'new'='DELETED'
      AND upper(trim(a.record_identifier))=upper(trim(l.reference_number))
      AND ${reference === undefined ? sql`TRUE` : sql`upper(trim(l.reference_number))=upper(trim(${reference}))`}
      AND NOT EXISTS (SELECT 1 FROM factory_bales b WHERE b.id=${id}
        OR (b.company_id=${companyId} AND upper(trim(b.reference_number))=upper(trim(l.reference_number))))
      AND NOT EXISTS (SELECT 1 FROM bale_label_prints other WHERE other.company_id=${companyId}
        AND other.id<>l.id AND (other.production_bale_id=${id} OR upper(trim(other.reference_number))=upper(trim(l.reference_number))))
      AND NOT EXISTS (SELECT 1 FROM factory_physical_bale_deletions d WHERE d.company_id=${companyId} AND d.bale_id=${id})
      AND NOT EXISTS (SELECT 1 FROM canonical_stock_movements m WHERE m.company_id=${companyId}
        AND m.source_id=${String(id)} AND m.source_type LIKE 'factory_bale%')
      AND NOT EXISTS (SELECT 1 FROM customer_order_bales b JOIN customer_orders o ON o.id=b.order_id
        WHERE o.company_id=${companyId} AND (b.bale_id=${id} OR upper(trim(b.bale_reference))=upper(trim(l.reference_number))))
      AND NOT EXISTS (SELECT 1 FROM customer_order_bales_history b JOIN customer_orders o ON o.id=b.order_id
        WHERE o.company_id=${companyId} AND (b.bale_id=${id} OR upper(trim(b.bale_reference))=upper(trim(l.reference_number))))
      AND NOT EXISTS (SELECT 1 FROM factory_pos_sale_bales b WHERE b.company_id=${companyId} AND b.bale_id=${id})
    LIMIT 2
  `);
  return result.rows.length === 1 ? result.rows[0] : null;
}

export async function hasLegacyMissingBale(companyId: number, id: number, reference: string) {
  return !!(await findLegacyMissingBale(db, companyId, id, reference));
}

export type LegacyReconstruction = {
  locationId: number;
  weightKg: string;
  totalCost: string;
  stockEntryDate: string;
  confirmedExistingStock: true;
};

/** Reconstruct as DELETED only. The user must supply facts absent from the
 * archive. No inventory receipt, GL posting or production timestamp is invented. */
export async function reconstructLegacyMissingBaleTx(
  tx: DbTransaction,
  companyId: number,
  id: number,
  input: LegacyReconstruction,
  actorId: string,
  actorName: string,
  reason: string
) {
  const refuse = (message: string): never => {
    throw new BaleStatusChangeRefusal(message, [{ id, from: "DELETED", to: "DELETED" }]);
  };
  const evidence = await findLegacyMissingBale(tx, companyId, id);
  if (!evidence) return null;
  const weight = new Decimal(input.weightKg);
  const total = new Decimal(input.totalCost);
  if (!weight.isFinite() || weight.lte(0) || !total.isFinite() || total.lt(0) || !input.confirmedExistingStock)
    refuse("Verify the weight, historical cost and existing ERP inventory before recovering.");
  const date = new Date(input.stockEntryDate + "T00:00:00Z");
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== input.stockEntryDate ||
    input.stockEntryDate > evidence.deleted_at.slice(0, 10)
  )
    refuse("The verified original stock entry date must be on or before deletion.");
  const result = await tx.execute<{ id: number; code: string; name: string; article_code: string }>(sql`
    SELECT p.id,p.code,p.name,coalesce(nullif(p.article_code,''),p.code) AS article_code
    FROM factory_bale_products p JOIN stock_items s ON s.company_id=p.company_id
      AND s.code=coalesce(nullif(p.article_code,''),p.code)
    JOIN locations l ON l.id=${input.locationId} AND l.company_id=p.company_id
    JOIN inventory i ON i.company_id=p.company_id AND i.stock_item_id=s.id AND i.location_id=l.id
    WHERE p.company_id=${companyId} AND p.id=${evidence.product_id}
      AND p.active=true AND p.deleted_at IS NULL AND s.active=true AND s.deleted_at IS NULL
      AND l.active=true AND l.deleted_at IS NULL
      AND upper(trim(coalesce(nullif(p.article_code,''),p.code)))=upper(trim(${evidence.article_code}))
      AND i.quantity >= 1 + (SELECT count(*) FROM factory_bales b
        WHERE b.company_id=p.company_id AND b.erp_location_id=l.id AND b.deleted_at IS NULL
          AND b.status IN ('IN_STOCK','RESERVED_FOR_ORDER','LOST')
          AND (b.product_id=p.id OR (b.product_id IS NULL AND coalesce(b.article_code,b.bale_code)=s.code)))
    FOR UPDATE OF i
  `);
  if (result.rows.length !== 1)
    refuse(
      "The selected location has no unmatched ERP stock unit for this product. Reconcile its stock balance before recovering."
    );
  const product = result.rows[0];
  const [row] = await tx
    .insert(factoryBales)
    .values({
      id,
      companyId,
      referenceNumber: evidence.reference_number,
      productId: product.id,
      baleCode: product.code,
      articleCode: product.article_code,
      productName: product.name,
      weightKg: weight.toFixed(3),
      costPerKg: total.div(weight).toFixed(7),
      totalCost: total.toFixed(7),
      erpLocationId: input.locationId,
      stockEntryDate: input.stockEntryDate,
      status: "DELETED",
      deletedAt: new Date(evidence.deleted_at),
    })
    .onConflictDoNothing()
    .returning({ id: factoryBales.id, status: factoryBales.status });
  if (!row) refuse("The original reference or bale ID is already in use.");
  await writeAuditEvent(
    {
      userId: actorId,
      username: actorName,
      companyId,
      action: "restore",
      tableName: "factory_bales",
      recordId: id,
      recordIdentifier: evidence.reference_number,
      changes: {
        reconstructedDeletedRecord: { new: true },
        sourceAuditId: { new: evidence.audit_id },
        sourceLabelId: { new: evidence.label_id },
        verifiedInputs: { new: input },
        reason: { new: reason },
      },
    },
    tx
  );
  return row;
}
