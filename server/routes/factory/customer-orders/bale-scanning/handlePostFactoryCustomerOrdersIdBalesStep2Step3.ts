// Extracted from ./handlePostFactoryCustomerOrdersIdBalesStep2.ts
import { normalizeLoadingArticleCode } from "./proformaScanPolicy";
import { resolvePriorityScanArticleTarget } from "../priorityScanQueue";
import { sql } from "drizzle-orm";
import { firstRow } from "../../../../lib/queryResult";
import type {
  BaleScanContext,
  BaleScanStop,
  BaleScanTx,
  ScannedLoadingBale,
} from "./handlePostFactoryCustomerOrdersIdBalesStep2Types";

/** Refuses a bale already in an active order and confirms the Priority Scan route. */
export async function handlePostFactoryCustomerOrdersIdBalesStep2Step3(
  tx: BaleScanTx,
  {
    bale,
    companyId,
    isPriorityScan,
    orderId,
    scanCode,
  }: Pick<BaleScanContext, "companyId" | "isPriorityScan" | "orderId" | "scanCode"> & { bale: ScannedLoadingBale }
): Promise<
  | BaleScanStop
  | {
      done: false;
      effectiveArticleCode: string;
      normalizedEffectiveArticleCode: string;
      priorityScanSnapshot: { priority: number; color: string } | null;
    }
> {
  // One active-order lookup covers both "already in this order" and
  // "already in another order". V5 bales stay IN_STOCK while loading, so
  // status alone cannot enforce this duplicate rule.
  const activeOrderCheck = await tx.execute(
    sql`SELECT cob.order_id, co.status, co.invoice_number
              FROM customer_order_bales cob
              JOIN customer_orders co ON co.id = cob.order_id
              WHERE cob.bale_id = ${bale.id}
                AND co.company_id = ${companyId}
                AND co.deleted_at IS NULL
                AND co.status != 'CANCELLED'
              ORDER BY CASE WHEN cob.order_id = ${orderId} THEN 0 ELSE 1 END, cob.order_id
              LIMIT 1`
  );
  const crossOrderDupRow = firstRow(activeOrderCheck);
  if (crossOrderDupRow) {
    if (Number(crossOrderDupRow.order_id) === orderId) {
      return {
        done: true as const,
        value: { ok: false, httpStatus: 400, body: { message: "Bale already added to this order" } },
      };
    }
    const orderRef = crossOrderDupRow.invoice_number
      ? `invoice ${crossOrderDupRow.invoice_number}`
      : `loading #${crossOrderDupRow.order_id}`;
    return {
      done: true as const,
      value: {
        ok: false,
        httpStatus: 400,
        body: {
          message: `Bale ${bale.referenceNumber || scanCode} is already in ${orderRef} (${crossOrderDupRow.status}). Remove it from that order first.`,
        },
      },
    };
  }

  // Non-bale priority exclusions apply to automatic allocation and background
  // Daily/Ground Scan only. An operator may still manually scan an exact
  // reference here into an eligible priority loading, with the normal
  // proforma capacity, duplicate, company and stock-location protections.
  const effectiveArticleCode: string = (bale.articleCode || bale.productArticleCode || "").trim();
  const normalizedEffectiveArticleCode = normalizeLoadingArticleCode(effectiveArticleCode);
  let priorityScanSnapshot: { priority: number; color: string } | null = null;

  if (isPriorityScan) {
    const authoritativeTarget = effectiveArticleCode
      ? await resolvePriorityScanArticleTarget(tx, companyId, effectiveArticleCode)
      : null;
    if (!authoritativeTarget || authoritativeTarget.orderId !== orderId) {
      return {
        done: true as const,
        value: {
          ok: false,
          httpStatus: 409,
          body: {
            code: "PRIORITY_SCAN_ROUTE_CHANGED",
            message: authoritativeTarget
              ? `Priority Scan routing changed to Loading #${authoritativeTarget.orderId}. Routing again.`
              : "This reference is no longer required by an active Priority Scan loading.",
          },
        },
      };
    }
    priorityScanSnapshot = {
      priority: authoritativeTarget.priority,
      color: authoritativeTarget.color,
    };
  }

  return { done: false as const, effectiveArticleCode, normalizedEffectiveArticleCode, priorityScanSnapshot };
}
