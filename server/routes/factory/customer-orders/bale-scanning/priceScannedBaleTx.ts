// Extracted from ./recordOrderBaleScan.ts
import type { Request } from "express";
import {
  shouldEnforceProformaOverload,
  shouldRequireProformaMembership,
} from "../../../../services/factory/customer-orders/bale-scanning/proformaScanPolicy";
import { getProformaCapacitySnapshot } from "../../../../services/factory/customer-orders/proforma-capacity/proformaCapacity";
import { evaluateProformaArticleCapacity } from "../../../../services/factory/customer-orders/proformaCapacityEnforcement";
import { customerProformaLines } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { resultRows } from "../../../../lib/queryResult";
import { resolveScannedBalePrice } from "../../../../services/factory/customer-orders/bale-scanning/scannedBalePrice";
import type { BaleScanContext, BaleScanStop, BaleScanTx, ScannedLoadingBale } from "./orderBaleScanTypes";

/** Prices the bale for this order and applies the proforma capacity rules. */
export async function priceScannedBaleTx(
  tx: BaleScanTx,
  {
    bale,
    companyId,
    effectiveArticleCode,
    isPriorityScan,
    normalizedEffectiveArticleCode,
    order,
    orderId,
  }: Pick<BaleScanContext, "companyId" | "isPriorityScan" | "order" | "orderId"> & {
    bale: ScannedLoadingBale;
    effectiveArticleCode: string;
    normalizedEffectiveArticleCode: string;
  },
  req: Request
): Promise<BaleScanStop | { done: false; priceUsed: string }> {
  const ignoreProforma = !isPriorityScan && req.body.allowBypassProforma === true;
  const buildShouldEnforceProformaOverloadInput = () => ({
    ignoreProforma,
    allowBypassOverload: !isPriorityScan && req.body.allowBypassOverload === true,
    isReinstatingRemovedBale: !isPriorityScan && bale.removedFromThisOrder,
  });
  const enforceOverload = shouldEnforceProformaOverload(buildShouldEnforceProformaOverloadInput());
  let priceUsed = resolveScannedBalePrice({ weightKg: bale.weightKg, sellingPrice: bale.productSellingPrice });

  if (order.proformaIdUsed) {
    const matchingProformaLines = await tx
      .select({
        pricingMode: customerProformaLines.pricingMode,
        pricePerKg: customerProformaLines.pricePerKg,
        pricePerBale: customerProformaLines.pricePerBale,
      })
      .from(customerProformaLines)
      .where(
        and(
          eq(customerProformaLines.proformaId, order.proformaIdUsed),
          sql`LOWER(TRIM(${customerProformaLines.articleCode})) = ${normalizedEffectiveArticleCode}`
        )
      );
    const pricingLine = matchingProformaLines[0] || null;
    // A loading-specific override wins over the reusable master price
    // for THIS order only, including articles already on its master.
    const extraPrice = resultRows<{ price_per_bale: string }>(
      await tx.execute(sql`
            SELECT price_per_bale::text AS price_per_bale
            FROM customer_order_extra_expected_lines
            WHERE company_id = ${companyId} AND order_id = ${orderId}
              AND UPPER(TRIM(article_code)) = UPPER(TRIM(${effectiveArticleCode}))
            LIMIT 1
          `)
    )[0];
    priceUsed = resolveScannedBalePrice({
      weightKg: bale.weightKg,
      containerPrice: extraPrice?.price_per_bale,
      proformaPrice: pricingLine,
      sellingPrice: bale.productSellingPrice,
    });

    if (!ignoreProforma) {
      const capacity = await getProformaCapacitySnapshot(tx, {
        companyId,
        proformaId: order.proformaIdUsed,
        currentOrderId: orderId,
      });
      if (!capacity) {
        return {
          done: true as const,
          value: {
            ok: false,
            httpStatus: 400,
            body: {
              confirmationRequired: true,
              confirmationType: "not_in_proforma",
              notInProforma: true,
              message: "Linked proforma is unavailable. Scan again to bypass.",
            },
          },
        };
      }
      const decision = evaluateProformaArticleCapacity(capacity, effectiveArticleCode, 1, "per_loading");
      const hasQuantityExceededDecisionConsumed = () => decision.reason === "quantity_exceeded" && enforceOverload;
      if (hasQuantityExceededDecisionConsumed()) {
        return {
          done: true as const,
          value: {
            ok: false,
            httpStatus: 400,
            body: {
              confirmationRequired: true,
              confirmationType: "overload",
              overloaded: true,
              capacity: decision,
              message: `Quantity exceeded (${decision.consumedQty}/${decision.requestedQty}). Scan again to bypass.`,
            },
          },
        };
      }
      if (
        decision.reason === "not_in_proforma" &&
        shouldRequireProformaMembership({ ignoreProforma, hasProformaLine: false })
      ) {
        return {
          done: true as const,
          value: {
            ok: false,
            httpStatus: 400,
            body: {
              confirmationRequired: true,
              confirmationType: "not_in_proforma",
              notInProforma: true,
              capacity: decision,
              message: "Item loaded not requested. Please scan again to bypass.",
            },
          },
        };
      }
    }
  }

  return { done: false as const, priceUsed };
}
