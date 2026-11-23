// Extracted from ./scan.ts to keep that module under the source-size cap.
import type { Request } from "express";
import { db } from "../../../../db";
import { recalculateOrderTotalsForScannedArticle } from "./incrementalTotals";

import { customerOrderBales, factoryBales } from "@shared/schema";
import { eq, sql } from "drizzle-orm";
import {
  handlePostFactoryCustomerOrdersIdBalesStep1,
  type PickResult,
} from "./handlePostFactoryCustomerOrdersIdBalesStep1";
import { handlePostFactoryCustomerOrdersIdBalesStep2Step1 } from "./handlePostFactoryCustomerOrdersIdBalesStep2Step1";
import { handlePostFactoryCustomerOrdersIdBalesStep2Step2 } from "./handlePostFactoryCustomerOrdersIdBalesStep2Step2";
import { handlePostFactoryCustomerOrdersIdBalesStep2Step3 } from "./handlePostFactoryCustomerOrdersIdBalesStep2Step3";
import { handlePostFactoryCustomerOrdersIdBalesStep2Step4 } from "./handlePostFactoryCustomerOrdersIdBalesStep2Step4";

export async function handlePostFactoryCustomerOrdersIdBalesStep2(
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
    Extract<Awaited<ReturnType<typeof handlePostFactoryCustomerOrdersIdBalesStep1>>, { done: false }>,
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
    const step1 = await handlePostFactoryCustomerOrdersIdBalesStep2Step1(tx, {
      companyId,
      isPriorityScan,
      order,
      orderId,
    });
    if (step1.done) return step1.value;

    const step2 = await handlePostFactoryCustomerOrdersIdBalesStep2Step2(tx, {
      availableNameCondition,
      companyId,
      isPriorityScan,
      orderId,
      parsedLocationId,
      scanCode,
      scanLower,
      uniqueIdentifierCondition,
    });
    if (step2.done) return step2.value;
    const { bale } = step2;

    const step3 = await handlePostFactoryCustomerOrdersIdBalesStep2Step3(tx, {
      bale,
      companyId,
      isPriorityScan,
      orderId,
      scanCode,
    });
    if (step3.done) return step3.value;
    const { effectiveArticleCode, priorityScanSnapshot } = step3;

    const step4 = await handlePostFactoryCustomerOrdersIdBalesStep2Step4(
      tx,
      {
        bale,
        companyId,
        effectiveArticleCode,
        isPriorityScan,
        normalizedEffectiveArticleCode: step3.normalizedEffectiveArticleCode,
        order,
        orderId,
      },
      req
    );
    if (step4.done) return step4.value;
    const { priceUsed } = step4;

    const resolvedBaleName =
      bale.canonicalProductName || bale.productName || bale.articleCode || bale.baleCode || "Bale";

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
      await tx
        .update(factoryBales)
        .set({ status: "RESERVED_FOR_ORDER", updatedAt: new Date() })
        .where(eq(factoryBales.id, bale.id));
    }

    // A successful Priority Scan is also a Daily Scan verification for the
    // bale's production day. Keep this in the same transaction so the two
    // scan views can never disagree after a successful allocation. The
    // unique constraint makes rescans/idempotent retries harmless.
    if (isPriorityScan && bale.stockEntryDate) {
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
              ${req.session.userId == null ? null : String(req.session.userId)}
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
