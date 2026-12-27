// Extracted from ./registerOrderFinalizeLoadingRoute.ts to keep that module under the source-size cap.
import type { Request } from "express";
import { db } from "../../../../db";
import { syncProformaReservations } from "../../../../services/factory/stock-allocation-v2/_stockReservationHelper";
import { customerOrderBales, customerOrders, customerProformaLines, customerProformas } from "@shared/schema";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { parseFinalizeLoadingRequest } from "./parseFinalizeLoadingRequest";
import { prepareLoadingFinalizationTx } from "./prepareLoadingFinalizationTx";
import { writeLoadingFinalizationTx } from "./writeLoadingFinalizationTx";
import { defined } from "@shared/defined";

/** Proforma lines still owed after the bales loaded across every related loading, each with its remaining quantity. */
function remainingProformaLines(
  proformaLines: (typeof customerProformaLines.$inferSelect)[],
  relatedBales: { articleCode: string | null }[]
) {
  const normalizeArticleCode = (value: string | null | undefined) => (value || "").trim().toLowerCase();
  const loadedByArticle = new Map<string, number>();
  for (const bale of relatedBales) {
    const articleCode = normalizeArticleCode(bale.articleCode);
    if (!articleCode) continue;
    loadedByArticle.set(articleCode, (loadedByArticle.get(articleCode) || 0) + 1);
  }
  // Apply loaded bales once across duplicate/case-variant article lines,
  // retaining each source line's own pricing for whatever remains.
  const unallocatedLoadedByArticle = new Map(loadedByArticle);
  const remainingLines = proformaLines.flatMap((line) => {
    const articleCode = normalizeArticleCode(line.articleCode);
    const loaded = unallocatedLoadedByArticle.get(articleCode) || 0;
    const appliedLoaded = Math.min(line.quantity, loaded);
    unallocatedLoadedByArticle.set(articleCode, loaded - appliedLoaded);
    const quantity = line.quantity - appliedLoaded;
    return quantity > 0 ? [{ line, quantity }] : [];
  });
  return remainingLines;
}

export async function finalizeOrderLoading(
  {
    companyId,
    createCarryoverProforma,
    createNextLoading,
    effectiveFinalizedAt,
    orderId,
    overrideLoadingDate,
    txDate,
  }: Pick<
    Extract<Awaited<ReturnType<typeof parseFinalizeLoadingRequest>>, { done: false }>,
    | "companyId"
    | "createCarryoverProforma"
    | "createNextLoading"
    | "effectiveFinalizedAt"
    | "orderId"
    | "overrideLoadingDate"
    | "txDate"
  >,
  req: Request
) {
  const finalized = await db.transaction(async (tx) => {
    const preparedLoading = await prepareLoadingFinalizationTx(tx, orderId, companyId, createNextLoading);
    const { order, bales, nextLoadingLines, nextLoadingRemainingBales } = preparedLoading;

    let carriedOverProforma: typeof customerProformas.$inferSelect | null = null;
    if (createCarryoverProforma && order.proformaIdUsed) {
      const [proforma] = await tx
        .select()
        .from(customerProformas)
        .where(
          and(
            eq(customerProformas.id, order.proformaIdUsed),
            eq(customerProformas.companyId, companyId),
            eq(customerProformas.customerId, order.customerId),
            eq(customerProformas.isActive, true),
            isNull(customerProformas.deletedAt)
          )
        )
        .for("update");
      const proformaLines = proforma
        ? await tx
            .select()
            .from(customerProformaLines)
            .where(eq(customerProformaLines.proformaId, order.proformaIdUsed))
        : [];
      const relatedOrders = await tx
        .select({ id: customerOrders.id, status: customerOrders.status })
        .from(customerOrders)
        .where(
          and(
            eq(customerOrders.companyId, companyId),
            eq(customerOrders.proformaIdUsed, order.proformaIdUsed),
            ne(customerOrders.status, "CANCELLED"),
            isNull(customerOrders.deletedAt)
          )
        );
      const activeRelatedOrder = relatedOrders.find(
        (related) => related.id !== orderId && ["DRAFT", "LOADING", "PENDING_VERIFICATION"].includes(related.status)
      );
      if (activeRelatedOrder) {
        throw new Error(`Cannot move remaining while loading #${activeRelatedOrder.id} still uses this proforma`);
      }
      const relatedOrderIds = relatedOrders.map((related) => related.id);
      const relatedBales =
        relatedOrderIds.length > 0
          ? await tx
              .select({ articleCode: customerOrderBales.articleCode })
              .from(customerOrderBales)
              .where(inArray(customerOrderBales.orderId, relatedOrderIds))
          : [];
      const remainingLines = remainingProformaLines(proformaLines, relatedBales);
      const remainingTotal = remainingLines.reduce((sum, { quantity }) => sum + quantity, 0);

      if (proforma && remainingTotal > 0) {
        const carriedOverName = `${proforma.name} - ${remainingTotal} Remaining - Carried Over`;
        [carriedOverProforma] = await tx
          .insert(customerProformas)
          .values({
            companyId,
            customerId: order.customerId,
            name: carriedOverName,
            destination: proforma.destination,
            isActive: true,
            status: "ACTIVE",
          })
          .returning();
        const carriedOverProformaId = defined(carriedOverProforma, "carried-over proforma").id;

        await tx.insert(customerProformaLines).values(
          remainingLines.map(({ line, quantity }) => ({
            proformaId: carriedOverProformaId,
            articleCode: line.articleCode,
            productName: line.productName,
            quantity,
            pricePerBale: line.pricePerBale,
            productionPricePerBale: line.productionPricePerBale,
            priceFixed: line.priceFixed,
            pricingMode: line.pricingMode,
            pricePerKg: line.pricePerKg,
          }))
        );

        // The carried-over proforma replaces the original document's
        // outstanding commitment. Release the original reservation and
        // reserve only the copied remaining quantities, atomically.
        await tx
          .update(customerProformas)
          .set({
            isActive: false,
            status: "PARTIALLY_DISPATCHED",
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(customerProformas.id, proforma.id),
              eq(customerProformas.companyId, companyId),
              eq(customerProformas.customerId, order.customerId)
            )
          );
        await syncProformaReservations(tx, companyId, proforma.id);
        await syncProformaReservations(tx, companyId, carriedOverProforma.id);
      }
    }

    return await writeLoadingFinalizationTx(
      { order, bales, nextLoadingLines, nextLoadingRemainingBales },
      tx,
      overrideLoadingDate,
      effectiveFinalizedAt,
      orderId,
      companyId,
      txDate,
      createNextLoading,
      req,
      carriedOverProforma
    );
  });
  return { finalized };
}
