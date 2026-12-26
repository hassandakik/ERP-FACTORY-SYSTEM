// Extracted from ./recordOrderBaleScan.ts
import { customerOrderBaleRemovals, factoryBales } from "@shared/schema";
import { errorFacts } from "@shared/errorFacts";
import { and, eq, or, sql } from "drizzle-orm";
import { explainUnavailableBale } from "../../../../services/factory/baleWhereabouts";
import type { BaleScanContext, BaleScanStop, BaleScanTx, ScannedLoadingBale } from "./orderBaleScanTypes";

/** Finds and locks the scanned bale, refusing one that is not free to load. */
export async function lockScannedBaleTx(
  tx: BaleScanTx,
  {
    availableNameCondition,
    companyId,
    isPriorityScan,
    orderId,
    parsedLocationId,
    scanCode,
    scanLower,
    uniqueIdentifierCondition,
  }: Pick<
    BaleScanContext,
    | "availableNameCondition"
    | "companyId"
    | "isPriorityScan"
    | "orderId"
    | "parsedLocationId"
    | "scanCode"
    | "scanLower"
    | "uniqueIdentifierCondition"
  >
): Promise<BaleScanStop | { done: false; bale: ScannedLoadingBale }> {
  const [bale] = await tx
    .select({
      id: factoryBales.id,
      status: factoryBales.status,
      referenceNumber: factoryBales.referenceNumber,
      baleCode: factoryBales.baleCode,
      articleCode: factoryBales.articleCode,
      productName: factoryBales.productName,
      productId: factoryBales.productId,
      weightKg: factoryBales.weightKg,
      stockEntryDate: factoryBales.stockEntryDate,
      productArticleCode: sql<string | null>`(
              SELECT fbp.article_code
              FROM factory_bale_products fbp
              WHERE fbp.id = ${factoryBales.productId}
                AND fbp.company_id = ${companyId}
              LIMIT 1
            )`,
      canonicalProductName: sql<string | null>`(
              SELECT fbp.name
              FROM factory_bale_products fbp
              WHERE fbp.id = ${factoryBales.productId}
                AND fbp.company_id = ${companyId}
              LIMIT 1
            )`,
      canonicalProductNameAr: sql<string | null>`(
              SELECT fbp.name_ar
              FROM factory_bale_products fbp
              WHERE fbp.id = ${factoryBales.productId}
                AND fbp.company_id = ${companyId}
              LIMIT 1
            )`,
      productSellingPrice: sql<string | null>`(
              SELECT fbp.selling_price
              FROM factory_bale_products fbp
              WHERE fbp.id = ${factoryBales.productId}
                AND fbp.company_id = ${companyId}
              LIMIT 1
            )`,
      // Drizzle renders ${factoryBales.id} as a bare "id" in a single-table select
      // list, which inside these subqueries would bind to cob.id / cobr.id, so the
      // outer bale id is named explicitly.
      reservedInThisOrder: sql<boolean>`EXISTS (
              SELECT 1
              FROM customer_order_bales cob
              WHERE cob.order_id = ${orderId}
                AND cob.bale_id = ${sql.raw("factory_bales.id")}
            )`,
      removedFromThisOrder: sql<boolean>`EXISTS (
              SELECT 1
              FROM ${customerOrderBaleRemovals} cobr
              WHERE cobr.order_id = ${orderId}
                AND cobr.bale_id = ${sql.raw("factory_bales.id")}
            )`,
    })
    .from(factoryBales)
    .where(
      and(
        eq(factoryBales.companyId, companyId),
        or(
          and(eq(factoryBales.status, "RESERVED_FOR_ORDER"), uniqueIdentifierCondition),
          and(
            eq(factoryBales.status, "IN_STOCK"),
            eq(factoryBales.erpLocationId, parsedLocationId),
            availableNameCondition
          )
        )
      )
    )
    .orderBy(sql`CASE WHEN ${factoryBales.status} = 'RESERVED_FOR_ORDER' THEN 0 ELSE 1 END`, factoryBales.id)
    .limit(1)
    .for("update");

  if (!bale) {
    return {
      done: true as const,
      value: {
        ok: false,
        httpStatus: 404,
        body: await explainUnavailableBale(tx, companyId, scanCode),
      },
    };
  }

  if (isPriorityScan && bale.referenceNumber.toLowerCase() !== scanLower && bale.baleCode.toLowerCase() !== scanLower) {
    return {
      done: true as const,
      value: {
        ok: false,
        httpStatus: 400,
        body: { message: "Priority Scan requires an exact bale reference or bale code." },
      },
    };
  }

  if (bale.status === "RESERVED_FOR_ORDER") {
    const reservedBale = bale;
    if (reservedBale.reservedInThisOrder) {
      return {
        done: true as const,
        value: {
          ok: false,
          httpStatus: 400,
          body: {
            message: `Bale ${reservedBale.referenceNumber || scanCode} is already in this order`,
            facts: errorFacts({ bale: reservedBale.referenceNumber || scanCode, order: orderId }),
          },
        },
      };
    }
    return {
      done: true as const,
      value: {
        ok: false,
        httpStatus: 400,
        body: await explainUnavailableBale(tx, companyId, reservedBale.referenceNumber || scanCode),
      },
    };
  }

  return { done: false as const, bale };
}
