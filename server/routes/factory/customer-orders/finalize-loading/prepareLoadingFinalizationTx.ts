// Extracted from ./finalizeOrderLoading.ts
import { acquireProformaCapacityTransactionLock } from "../../../../services/factory/customer-orders/proformaCapacityConcurrency";
import { getProformaCapacitySnapshot } from "../../../../services/factory/customer-orders/proforma-capacity/proformaCapacity";
import { buildRemainingLoadingPlan } from "./remainingLoadingPlan";
import { getLoadingPlanKind, mergeNewProformaArticles, usesLiveMasterProforma } from "../shared/proformaPlan";
import {
  customerOrderBales,
  customerOrderExpectedLines,
  customerOrders,
  customerProformaLines,
  customerProformas,
} from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import { hasAnyPhysicalDispatchTx } from "../../../../services/factory/dispatchTripFinancialGuards";
import { parseFinalizeLoadingRequest } from "./parseFinalizeLoadingRequest";
import type { DbTransaction } from "../../../../db";

/** Locks the order for finalization, after its proforma's capacity lock. */
async function lockLoadingOrderTx(
  tx: DbTransaction,
  orderId: Pick<
    Extract<Awaited<ReturnType<typeof parseFinalizeLoadingRequest>>, { done: false }>,
    | "companyId"
    | "createCarryoverProforma"
    | "createNextLoading"
    | "effectiveFinalizedAt"
    | "orderId"
    | "overrideLoadingDate"
    | "txDate"
  >["orderId"],
  companyId: number
) {
  // Finalization consumes the proforma and may split a carried-over one,
  // so it serializes against scanners and imports on the same proforma.
  // Read the link with an unlocked select first so the proforma lock is
  // taken before the order row lock, the ordering every protected path
  // follows; the locked read below is still the authoritative one.
  const [orderProformaLink] = await tx
    .select({ proformaIdUsed: customerOrders.proformaIdUsed })
    .from(customerOrders)
    .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)));
  if (orderProformaLink?.proformaIdUsed) {
    await acquireProformaCapacityTransactionLock(tx, {
      companyId,
      proformaId: orderProformaLink.proformaIdUsed,
    });
  }

  const [order] = await tx
    .select()
    .from(customerOrders)
    .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)))
    .for("update");
  if (!order) throw new Error("Order not found");
  if (order.status !== "LOADING") throw new Error("Only LOADING orders can be finalized for loading");
  // Dispatch-managed loadings remain LOADING until the signed all-trip
  // combined-invoice workflow. Legacy closing marks every order bale SOLD
  // and switches to VERIFIED, invalidating reconciliation and risking
  // duplicate invoice accounting. Route operators to dispatch sign-off.
  if (await hasAnyPhysicalDispatchTx(tx, companyId, orderId)) {
    throw new Error(
      "DISPATCH_CONSOLIDATION_REQUIRED: This loading has dispatch trips. Close and financially post every trip, then open Dispatch Comparison to reconcile and finalize the one combined invoice with its net dispatch charges."
    );
  }
  if (order.proformaIdUsed && order.proformaIdUsed !== orderProformaLink?.proformaIdUsed) {
    await acquireProformaCapacityTransactionLock(tx, {
      companyId,
      proformaId: order.proformaIdUsed,
    });
  }
  return order;
}

export async function prepareLoadingFinalizationTx(
  tx: DbTransaction,
  orderId: Pick<
    Extract<Awaited<ReturnType<typeof parseFinalizeLoadingRequest>>, { done: false }>,
    | "companyId"
    | "createCarryoverProforma"
    | "createNextLoading"
    | "effectiveFinalizedAt"
    | "orderId"
    | "overrideLoadingDate"
    | "txDate"
  >["orderId"],
  companyId: Pick<
    Extract<Awaited<ReturnType<typeof parseFinalizeLoadingRequest>>, { done: false }>,
    | "companyId"
    | "createCarryoverProforma"
    | "createNextLoading"
    | "effectiveFinalizedAt"
    | "orderId"
    | "overrideLoadingDate"
    | "txDate"
  >["companyId"],
  createNextLoading: Pick<
    Extract<Awaited<ReturnType<typeof parseFinalizeLoadingRequest>>, { done: false }>,
    | "companyId"
    | "createCarryoverProforma"
    | "createNextLoading"
    | "effectiveFinalizedAt"
    | "orderId"
    | "overrideLoadingDate"
    | "txDate"
  >["createNextLoading"]
) {
  const order = await lockLoadingOrderTx(tx, orderId, companyId);

  const bales = await tx.select().from(customerOrderBales).where(eq(customerOrderBales.orderId, orderId));
  if (bales.length === 0) throw new Error("Order has no bales scanned");

  // Freeze the CURRENT master at finalization for an ordinary loading.
  // A continuation retains its own persisted remaining-only quantities.
  const planKind = order.proformaIdUsed ? await getLoadingPlanKind(tx, companyId, orderId) : "snapshot";
  const usesLiveMaster = usesLiveMasterProforma(order.status, planKind);
  if (usesLiveMaster && order.proformaIdUsed) {
    const currentMaster = await tx
      .select()
      .from(customerProformaLines)
      .where(eq(customerProformaLines.proformaId, order.proformaIdUsed));
    await tx
      .delete(customerOrderExpectedLines)
      .where(
        and(
          eq(customerOrderExpectedLines.companyId, companyId),
          eq(customerOrderExpectedLines.orderId, orderId),
          eq(customerOrderExpectedLines.proformaId, order.proformaIdUsed)
        )
      );
    if (currentMaster.length > 0) {
      await tx.insert(customerOrderExpectedLines).values(
        currentMaster.map((line) => ({
          companyId,
          orderId,
          proformaId: order.proformaIdUsed,
          proformaLineId: line.id,
          articleCode: line.articleCode,
          productName: line.productName,
          expectedQty: line.quantity,
        }))
      );
    }
  }

  // Use the current loading's own immutable expected plan, when present.
  // Otherwise this is the first container and the proforma is the plan.
  // In both cases only this container's bales are subtracted.
  const nextLoadingLines: Array<{
    articleCode: string;
    productName: string | null;
    expectedQty: number;
    proformaLineId: number | null;
  }> = [];
  const calculateRemainingBales = async () => {
    let nextLoadingRemainingBales = 0;
    if (createNextLoading) {
      if (!order.proformaIdUsed) {
        throw new Error("A linked proforma is required to open a loading for remaining quantities");
      }
      const [proforma] = await tx
        .select({ id: customerProformas.id, isActive: customerProformas.isActive })
        .from(customerProformas)
        .where(
          and(
            eq(customerProformas.id, order.proformaIdUsed),
            eq(customerProformas.companyId, companyId),
            eq(customerProformas.customerId, order.customerId),
            isNull(customerProformas.deletedAt)
          )
        );
      if (!proforma?.isActive) throw new Error("Linked proforma is no longer active");

      const existingPlan = await tx
        .select({
          articleCode: customerOrderExpectedLines.articleCode,
          productName: customerOrderExpectedLines.productName,
          expectedQty: customerOrderExpectedLines.expectedQty,
          proformaLineId: customerOrderExpectedLines.proformaLineId,
        })
        .from(customerOrderExpectedLines)
        .where(
          and(
            eq(customerOrderExpectedLines.orderId, orderId),
            eq(customerOrderExpectedLines.companyId, companyId),
            eq(customerOrderExpectedLines.proformaId, proforma.id)
          )
        );
      const proformaLines = await tx
        .select({
          id: customerProformaLines.id,
          articleCode: customerProformaLines.articleCode,
          productName: customerProformaLines.productName,
          quantity: customerProformaLines.quantity,
          createdAt: customerProformaLines.createdAt,
        })
        .from(customerProformaLines)
        .where(eq(customerProformaLines.proformaId, proforma.id));

      // The shared capacity engine counts each distinct physical bale once,
      // including the article-code fallbacks used by the scan route.
      const capacity = await getProformaCapacitySnapshot(tx, {
        companyId,
        proformaId: proforma.id,
        currentOrderId: orderId,
      });
      if (!capacity) throw new Error("Unable to read loading capacity");
      const loadedByArticle = new Map(
        capacity.articles.map((article) => [article.normalizedArticleCode, article.currentOrderLoadedQty])
      );
      const masterPlan = proformaLines.map((line) => ({
        articleCode: line.articleCode,
        productName: line.productName,
        expectedQty: line.quantity,
        proformaLineId: line.id,
        createdAt: line.createdAt,
      }));
      const plan = buildRemainingLoadingPlan(
        usesLiveMaster
          ? masterPlan
          : mergeNewProformaArticles(existingPlan, masterPlan, planKind === "continuation", order.createdAt),
        loadedByArticle
      );
      nextLoadingLines.push(...plan.lines);
      nextLoadingRemainingBales = plan.remainingBales;
      if (nextLoadingRemainingBales <= 0) {
        throw new Error("This loading has no remaining proforma quantities; use Finalize Only");
      }
    }
    return nextLoadingRemainingBales;
  };
  const nextLoadingRemainingBales = await calculateRemainingBales();
  return { order, bales, nextLoadingLines, nextLoadingRemainingBales };
}
