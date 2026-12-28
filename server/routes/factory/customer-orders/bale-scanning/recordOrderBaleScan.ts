import type { ScannedLoadingBale } from "./orderBaleScanTypes";
// Extracted from ./scan.ts to keep that module under the source-size cap.
import type { Request } from "express";
import { db } from "../../../../db";
import { recalculateOrderTotalsForScannedArticle } from "../../../../services/factory/customer-orders/bale-scanning/incrementalTotals";

import { customerOrderBales } from "@shared/schema";
import { sql } from "drizzle-orm";
import { validateOrderBaleScanRequest } from "./validateOrderBaleScanRequest";
import type { PickResult } from "../../../../services/factory/customer-orders/bale-scanning/validateOrderBaleScanRequest";
import { lockOrderForBaleScanTx } from "./lockOrderForBaleScanTx";
import { lockScannedBaleTx } from "./lockScannedBaleTx";
import { checkBaleScanEligibilityTx } from "./checkBaleScanEligibilityTx";
import { priceScannedBaleTx } from "./priceScannedBaleTx";
import { transitionFactoryBalesTx } from "../../../../services/factory/factoryStockState";

export async function recordOrderBaleScan(
  {
    availableNameCondition,
    companyId,
    isPriorityScan,
    order,
    orderId,
    parsedLocationId,
    priorityScanBusinessDate,
    scanCode,
    scanLower,
    scannerName,
    uniqueIdentifierCondition,
  }: Pick<
    Extract<Awaited<ReturnType<typeof validateOrderBaleScanRequest>>, { done: false }>,
    | "availableNameCondition"
    | "companyId"
    | "isPriorityScan"
    | "order"
    | "orderId"
    | "parsedLocationId"
    | "priorityScanBusinessDate"
    | "scanCode"
    | "scanLower"
    | "scannerName"
    | "uniqueIdentifierCondition"
  >,
  req: Request
) {
  const result: PickResult = await db.transaction(async (tx) => {
    const orderForBaleScan = await lockOrderForBaleScanTx(tx, {
      companyId,
      isPriorityScan,
      order,
      orderId,
    });
    if (orderForBaleScan.done) return orderForBaleScan.value;

    const scannedBale = await lockScannedBaleTx(tx, {
      availableNameCondition,
      companyId,
      isPriorityScan,
      orderId,
      parsedLocationId,
      scanCode,
      scanLower,
      uniqueIdentifierCondition,
    });
    if (scannedBale.done) return scannedBale.value;
    const { bale } = scannedBale;

    const baleScanEligibility = await checkBaleScanEligibilityTx(tx, {
      bale,
      companyId,
      isPriorityScan,
      orderId,
      scanCode,
    });
    if (baleScanEligibility.done) return baleScanEligibility.value;
    const { effectiveArticleCode, priorityScanSnapshot } = baleScanEligibility;

    const pricedBale = await priceScannedBaleTx(
      tx,
      {
        bale,
        companyId,
        effectiveArticleCode,
        isPriorityScan,
        normalizedEffectiveArticleCode: baleScanEligibility.normalizedEffectiveArticleCode,
        order,
        orderId,
      },
      req
    );
    if (pricedBale.done) return pricedBale.value;
    const { priceUsed } = pricedBale;

    const resolvedBaleName = resolveScannedBale(bale);

    const [insertedOrderBale] = await tx
      .insert(customerOrderBales)
      .values({
        orderId,
        baleId: bale.id,
        baleReference: bale.referenceNumber,
        locationId: parsedLocationId,
        weight: bale.weightKg,
        articleCode: effectiveArticleCode || bale.articleCode,
        baleName: resolvedBaleName,
        baleNameAr: bale.canonicalProductNameAr,
        priceUsed,
        scannedBy: scannerName,
      })
      .returning();

    if (isPriorityScan && priorityScanSnapshot && priorityScanBusinessDate) {
      await tx.execute(sql`
            INSERT INTO factory_priority_scan_history
              (company_id, order_id, bale_id, reference_number, product_name, article_code,
               priority, color, business_date, scanned_by, assigned_by_user_id, proforma_id, allocation_source)
            VALUES (
              ${companyId},
              ${orderId},
              ${bale.id},
              ${bale.referenceNumber},
              ${resolvedBaleName},
              ${effectiveArticleCode || bale.articleCode},
              ${priorityScanSnapshot.priority},
              ${priorityScanSnapshot.color},
              ${priorityScanBusinessDate},
              ${scannerName},
              ${req.session.userId ?? null},
              ${order.proformaIdUsed ?? null},
              'manual'
            )
          `);
    }

    // V5 bales remain IN_STOCK during loading — only legacy V2/V3 orders set RESERVED_FOR_ORDER.
    if (!order.proformaIdUsed) {
      await transitionFactoryBalesTx(tx, { companyId, baleIds: [bale.id], toStatus: "RESERVED_FOR_ORDER" });
    }

    // A successful Priority Scan is also a Daily Scan verification for the
    // bale's production day. Keep this in the same transaction so the two
    // scan views can never disagree after a successful allocation. The
    // unique constraint makes rescans/idempotent retries harmless.
    if (isPriorityScan && bale.stockEntryDate) {
      const resolveSessionUserId = () => (req.session.userId == null ? null : String(req.session.userId));
      await tx.execute(sql`
            INSERT INTO factory_daily_bale_scans
              (company_id, scan_date, reference_number, article_code, product_name, weight_kg, scanned_by_user_id)
            VALUES (
              ${String(companyId)},
              ${bale.stockEntryDate},
              ${bale.referenceNumber},
              ${bale.articleCode},
              ${bale.productName},
              ${bale.weightKg},
              ${resolveSessionUserId()}
            )
            ON CONFLICT (company_id, scan_date, reference_number) DO NOTHING
          `);
    }
    const recalculated = await recalculateOrderTotalsForScannedArticle(
      tx,
      orderId,
      effectiveArticleCode || bale.articleCode
    );
    return {
      ok: true,
      bale: insertedOrderBale,
      line: recalculated.line,
      totals: recalculated.totals,
    };
  });
  return { result };
}

function resolveScannedBale(bale: ScannedLoadingBale) {
  const resolvedBaleName = bale.canonicalProductName || bale.productName || bale.articleCode || bale.baleCode || "Bale";
  return resolvedBaleName;
}
