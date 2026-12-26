// Extracted from ./recordOrderBaleScan.ts
import { normalizeLoadingArticleCode } from "./proformaScanPolicy";
import { resolvePriorityScanArticleTarget } from "../priority-scan-queue/priorityScanQueue";
import { errorFacts } from "@shared/errorFacts";
import { sql } from "drizzle-orm";
import { explainUnavailableBale } from "../../../../services/factory/baleWhereabouts";
import { firstRow } from "../../../../lib/queryResult";
import type { BaleScanContext, BaleScanStop, BaleScanTx, ScannedLoadingBale } from "./orderBaleScanTypes";

/** Refuses a bale already in an active order and confirms the Priority Scan route. */
export async function checkBaleScanEligibilityTx(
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
        value: {
          ok: false,
          httpStatus: 400,
          body: {
            message: `Bale ${bale.referenceNumber || scanCode} is already in this order`,
            facts: errorFacts({
              bale: bale.referenceNumber || scanCode,
              article: bale.articleCode,
              order: orderId,
              status: String(crossOrderDupRow.status ?? ""),
            }),
          },
        },
      };
    }
    return {
      done: true as const,
      value: {
        ok: false,
        httpStatus: 400,
        body: await explainUnavailableBale(tx, companyId, bale.referenceNumber || scanCode),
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
      const resolveMessage = () =>
        authoritativeTarget
          ? `Priority Scan routing changed to Loading #${authoritativeTarget.orderId}. Routing again.`
          : "This reference is no longer required by an active Priority Scan loading.";
      return {
        done: true as const,
        value: {
          ok: false,
          httpStatus: 409,
          body: {
            code: "PRIORITY_SCAN_ROUTE_CHANGED",
            message: resolveMessage(),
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
