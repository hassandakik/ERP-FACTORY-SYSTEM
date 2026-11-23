// Extracted from ./handlePostFactoryCustomerOrdersIdBalesStep2.ts
import type { Request } from "express";
import { shouldEnforceProformaOverload, shouldRequireProformaMembership } from "./proformaScanPolicy";
import { getProformaCapacitySnapshot } from "../proformaCapacity";
import { evaluateProformaArticleCapacity } from "../proformaCapacityEnforcement";
import { customerProformaLines } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { resultRows } from "../../../../lib/queryResult";
import { toMoney } from "../../../../lib/money";
import type {
  BaleScanContext,
  BaleScanStop,
  BaleScanTx,
  ScannedLoadingBale,
} from "./handlePostFactoryCustomerOrdersIdBalesStep2Types";

/** Prices the bale for this order and applies the proforma capacity rules. */
export async function handlePostFactoryCustomerOrdersIdBalesStep2Step4(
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
  const enforceOverload = shouldEnforceProformaOverload({
    ignoreProforma,
    allowBypassOverload: !isPriorityScan && req.body.allowBypassOverload === true,
    isReinstatingRemovedBale: !isPriorityScan && bale.removedFromThisOrder,
  });

  let priceUsed = bale.productSellingPrice || "0";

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
    if (extraPrice) {
      priceUsed = extraPrice.price_per_bale;
    } else if (pricingLine) {
      const pricingMode = pricingLine.pricingMode ?? "per_bale";
      const perKgVal = pricingLine.pricePerKg;
      if (pricingMode === "per_kg" && perKgVal) {
        // Exact: 3 kg at 1.115/kg is 3.345, which the float product rounded to 3.34.
        priceUsed = toMoney(bale.weightKg).times(toMoney(perKgVal)).toFixed(2);
      } else {
        priceUsed = pricingLine.pricePerBale || "0";
      }
    }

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
      if (decision.reason === "quantity_exceeded" && enforceOverload) {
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
