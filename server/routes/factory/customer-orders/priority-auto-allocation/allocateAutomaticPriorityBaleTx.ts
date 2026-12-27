// Extracted from ./priorityAutoAllocation.ts to keep that module under the source-size cap.
import { and, eq, sql } from "drizzle-orm";
import { firstRow } from "../../../../lib/queryResult";
import { getCompanyBusinessDate } from "../../../../lib/dateUtils";
import { storage } from "../../../../storage";
import { resolveScannedBalePrice } from "../bale-scanning/scannedBalePrice";
import {
  customerOrderBales,
  customerOrders,
  customerProformaLines,
  factoryBaleProducts,
  factoryBales,
} from "@shared/schema";
import { recalculateOrderTotalsForScannedArticle } from "../../../../services/factory/customer-orders/bale-scanning/incrementalTotals";
import { normalizeLoadingArticleCode } from "../../../../services/factory/customer-orders/bale-scanning/proformaScanPolicy";
import { evaluateProformaArticleCapacity } from "../../../../services/factory/customer-orders/proformaCapacityEnforcement";
import { getProformaCapacitySnapshot } from "../../../../services/factory/customer-orders/proforma-capacity/proformaCapacity";
import {
  advanceSatisfiedPriorityScanConfigsLockedTx,
  type PriorityScanTransaction,
  resolvePriorityScanArticleTarget,
} from "../../../../services/factory/customer-orders/priority-scan-queue/priorityScanQueue";
import { resolvePriorityAllocationBaleTx, type AutomaticPriorityAllocation } from "./resolvePriorityAllocationBaleTx";
export {
  isNonBalePriorityProductTx,
  automaticPriorityModeEnabled,
  type AutomaticPriorityAllocation,
} from "./resolvePriorityAllocationBaleTx";

/** Caller must hold PRIORITY_SCAN_LOCK_NAMESPACE/companyId. */
export async function allocateAutomaticPriorityBaleTx(
  tx: PriorityScanTransaction,
  args: {
    companyId: number;
    baleId: number;
    username: string | null;
    userId: string | null;
    source: "stock-entry" | "reprint";
  }
): Promise<AutomaticPriorityAllocation | null> {
  const priorityAllocationBale = await resolvePriorityAllocationBaleTx(args, tx);
  if (priorityAllocationBale.done) return priorityAllocationBale.value;
  const { companyId, baleId, username, userId, source, bale } = priorityAllocationBale;
  const resolveBaleArticleCode = () => (bale.articleCode || "").trim();
  const articleCode =
    resolveBaleArticleCode() ||
    (bale.productId
      ? (
          await tx
            .select({ articleCode: factoryBaleProducts.articleCode })
            .from(factoryBaleProducts)
            .where(and(eq(factoryBaleProducts.id, bale.productId), eq(factoryBaleProducts.companyId, companyId)))
            .limit(1)
        )[0]?.articleCode?.trim()
      : "") ||
    "";
  if (!articleCode) return null;

  // Lock proforma capacity in queue order BEFORE locking the bale, mirroring
  // the manual scanner's priority -> proforma -> bale locking convention.
  const target = await resolvePriorityScanArticleTarget(tx, companyId, articleCode);
  if (!target) return null;

  const [lockedBale] = await tx
    .select()
    .from(factoryBales)
    .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.id, baleId)))
    .for("update");
  if (!isReadyForAllocation(lockedBale)) return null;

  if (!(await lockMatchingOrder(tx, companyId, target.orderId, target.proformaId))) return null;

  // Under the proforma lock, recheck capacity and duplicates at the last write boundary.
  const snapshot = await getProformaCapacitySnapshot(tx, {
    companyId,
    proformaId: target.proformaId,
    currentOrderId: target.orderId,
  });
  // Use the same authoritative per-loading decision as the manual scanner.
  // Never fall back to a proforma's global capacity or bypass a full article.
  if (!snapshot) return null;
  const finalCapacityDecision = evaluateProformaArticleCapacity(snapshot, articleCode, 1, "per_loading");
  if (!finalCapacityDecision.allowed) return null;
  const duplicate = firstRow(
    await tx.execute(sql`
    SELECT cob.id FROM customer_order_bales cob
      JOIN customer_orders co ON co.id = cob.order_id
     WHERE (cob.bale_id = ${baleId} OR (cob.bale_reference = ${bale.referenceNumber} AND cob.bale_id IS NULL)) AND co.company_id = ${companyId}
       AND co.status <> 'CANCELLED' AND co.deleted_at IS NULL LIMIT 1
  `)
  );
  if (duplicate) return null;

  const [product] = lockedBale.productId
    ? await tx
        .select({
          name: factoryBaleProducts.name,
          nameAr: factoryBaleProducts.nameAr,
          sellingPrice: factoryBaleProducts.sellingPrice,
        })
        .from(factoryBaleProducts)
        .where(and(eq(factoryBaleProducts.companyId, companyId), eq(factoryBaleProducts.id, lockedBale.productId)))
        .limit(1)
    : [];
  const [proformaPrice] = await tx
    .select({
      pricingMode: customerProformaLines.pricingMode,
      pricePerKg: customerProformaLines.pricePerKg,
      pricePerBale: customerProformaLines.pricePerBale,
    })
    .from(customerProformaLines)
    .where(
      and(
        eq(customerProformaLines.proformaId, target.proformaId),
        sql`LOWER(TRIM(${customerProformaLines.articleCode})) = ${normalizeLoadingArticleCode(articleCode)}`
      )
    )
    .limit(1);
  const containerPrice = firstRow<{ price: string }>(
    await tx.execute(sql`
    SELECT price_per_bale::text AS price
      FROM customer_order_extra_expected_lines
     WHERE company_id=${companyId} AND order_id=${target.orderId}
       AND UPPER(TRIM(article_code))=UPPER(TRIM(${articleCode}))
     LIMIT 1
  `)
  );
  const priceUsed = resolveScannedBalePrice({
    weightKg: lockedBale.weightKg,
    containerPrice: containerPrice?.price,
    proformaPrice,
    sellingPrice: product?.sellingPrice,
  });
  const resolveBaleName = () => product?.name || lockedBale.productName || articleCode;
  const baleName = resolveBaleName();
  const buildValuesInput = () => ({
    orderId: target.orderId,
    baleId,
    baleReference: lockedBale.referenceNumber,
    locationId: lockedBale.erpLocationId,
    weight: lockedBale.weightKg,
    articleCode,
    baleName,
    baleNameAr: product?.nameAr || null,
    priceUsed,
    scannedBy: username,
  });
  await tx.insert(customerOrderBales).values(buildValuesInput());
  const businessDate = getCompanyBusinessDate((await storage.getCompanySettings(companyId))?.timezone);
  // The append-only scan timeline is the historical source of truth; the
  // active auto-allocation record links back to this exact event.
  const historyRow = firstRow(
    await tx.execute(sql`
    INSERT INTO factory_priority_scan_history
      (company_id, order_id, bale_id, reference_number, product_name, article_code,
       priority, color, business_date, scanned_by, assigned_by_user_id, proforma_id, allocation_source)
    VALUES (${companyId}, ${target.orderId}, ${baleId}, ${lockedBale.referenceNumber},
      ${baleName}, ${articleCode},
      ${target.priority}, ${target.color}, ${businessDate}, ${username}, ${userId},
      ${target.proformaId}, ${source})
    RETURNING id
  `)
  ) as { id: number | string } | undefined;
  if (!historyRow) throw new Error("Failed to save Priority Scan allocation history");

  await tx.execute(sql`
    INSERT INTO factory_priority_auto_allocations
      (company_id, bale_id, order_id, reference_number, priority, color, allocation_source,
       proforma_id, article_code, assigned_by_user_id, assigned_by_name, history_id)
    VALUES (${companyId}, ${baleId}, ${target.orderId},
      ${lockedBale.referenceNumber}, ${target.priority}, ${target.color}, ${source},
      ${target.proformaId}, ${articleCode}, ${userId}, ${username}, ${historyRow.id})
  `);

  if (lockedBale.stockEntryDate) {
    await tx.execute(sql`
      INSERT INTO factory_daily_bale_scans
        (company_id, scan_date, reference_number, article_code, product_name, weight_kg, scanned_by_user_id)
      VALUES (${String(companyId)}, ${lockedBale.stockEntryDate}, ${lockedBale.referenceNumber},
        ${articleCode}, ${product?.name || lockedBale.productName},
        ${lockedBale.weightKg}, ${userId})
      ON CONFLICT (company_id, scan_date, reference_number) DO NOTHING
    `);
  }
  await recalculateOrderTotalsForScannedArticle(tx, target.orderId, articleCode);
  await advanceSatisfiedPriorityScanConfigsLockedTx(tx, companyId, target.orderId);
  return {
    baleId,
    referenceNumber: lockedBale.referenceNumber,
    orderId: target.orderId,
    priority: target.priority,
    color: target.color,
    source,
    existing: false,
  };
}

type StockBale = typeof factoryBales.$inferSelect;
function isReadyForAllocation(bale: StockBale | undefined): bale is StockBale & { erpLocationId: number } {
  return !!bale && !bale.deletedAt && bale.status === "IN_STOCK" && !!bale.erpLocationId;
}
async function lockMatchingOrder(tx: PriorityScanTransaction, companyId: number, orderId: number, proformaId: number) {
  const [order] = await tx
    .select({ id: customerOrders.id, status: customerOrders.status, proformaIdUsed: customerOrders.proformaIdUsed })
    .from(customerOrders)
    .where(and(eq(customerOrders.companyId, companyId), eq(customerOrders.id, orderId)))
    .for("update");
  return !!order && order.status === "LOADING" && order.proformaIdUsed === proformaId;
}
