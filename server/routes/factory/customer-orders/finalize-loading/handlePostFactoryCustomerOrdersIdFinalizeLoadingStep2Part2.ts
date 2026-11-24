// Extracted from ./handlePostFactoryCustomerOrdersIdFinalizeLoadingStep2.ts
import type { Request } from "express";
import { getClientDate } from "../../../../lib/dateUtils";
import { writeDaybookEntry } from "../../_helpers";
import {
  customerOrderExpectedLines,
  customerOrders,
  customerProformas,
  customers,
  factoryBales,
  factoryDaybookEntries,
} from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";
import { plusMoney, toMoney } from "../../../../lib/money";
import { handlePostFactoryCustomerOrdersIdFinalizeLoadingStep1 } from "./handlePostFactoryCustomerOrdersIdFinalizeLoadingStep1";
import type { DbTransaction } from "../../../../db";
import type { handlePostFactoryCustomerOrdersIdFinalizeLoadingStep2Part1 } from "./handlePostFactoryCustomerOrdersIdFinalizeLoadingStep2Part1";

export async function handlePostFactoryCustomerOrdersIdFinalizeLoadingStep2Part2(
  {
    order,
    bales,
    nextLoadingLines,
    nextLoadingRemainingBales,
  }: Pick<
    Awaited<ReturnType<typeof handlePostFactoryCustomerOrdersIdFinalizeLoadingStep2Part1>>,
    "order" | "bales" | "nextLoadingLines" | "nextLoadingRemainingBales"
  >,
  tx: DbTransaction,
  overrideLoadingDate: Pick<
    Extract<Awaited<ReturnType<typeof handlePostFactoryCustomerOrdersIdFinalizeLoadingStep1>>, { done: false }>,
    | "companyId"
    | "createCarryoverProforma"
    | "createNextLoading"
    | "effectiveFinalizedAt"
    | "orderId"
    | "overrideLoadingDate"
    | "txDate"
  >["overrideLoadingDate"],
  effectiveFinalizedAt: Pick<
    Extract<Awaited<ReturnType<typeof handlePostFactoryCustomerOrdersIdFinalizeLoadingStep1>>, { done: false }>,
    | "companyId"
    | "createCarryoverProforma"
    | "createNextLoading"
    | "effectiveFinalizedAt"
    | "orderId"
    | "overrideLoadingDate"
    | "txDate"
  >["effectiveFinalizedAt"],
  orderId: Pick<
    Extract<Awaited<ReturnType<typeof handlePostFactoryCustomerOrdersIdFinalizeLoadingStep1>>, { done: false }>,
    | "companyId"
    | "createCarryoverProforma"
    | "createNextLoading"
    | "effectiveFinalizedAt"
    | "orderId"
    | "overrideLoadingDate"
    | "txDate"
  >["orderId"],
  companyId: Pick<
    Extract<Awaited<ReturnType<typeof handlePostFactoryCustomerOrdersIdFinalizeLoadingStep1>>, { done: false }>,
    | "companyId"
    | "createCarryoverProforma"
    | "createNextLoading"
    | "effectiveFinalizedAt"
    | "orderId"
    | "overrideLoadingDate"
    | "txDate"
  >["companyId"],
  txDate: Pick<
    Extract<Awaited<ReturnType<typeof handlePostFactoryCustomerOrdersIdFinalizeLoadingStep1>>, { done: false }>,
    | "companyId"
    | "createCarryoverProforma"
    | "createNextLoading"
    | "effectiveFinalizedAt"
    | "orderId"
    | "overrideLoadingDate"
    | "txDate"
  >["txDate"],
  createNextLoading: Pick<
    Extract<Awaited<ReturnType<typeof handlePostFactoryCustomerOrdersIdFinalizeLoadingStep1>>, { done: false }>,
    | "companyId"
    | "createCarryoverProforma"
    | "createNextLoading"
    | "effectiveFinalizedAt"
    | "orderId"
    | "overrideLoadingDate"
    | "txDate"
  >["createNextLoading"],
  req: Request,
  carriedOverProforma: typeof customerProformas.$inferSelect | null
) {
  const now = new Date();
  const [updated] = await tx
    .update(customerOrders)
    .set({
      status: "VERIFIED",
      // Remember that this invoice originated in the loading workflow.
      // The later invoice-finalization step must preserve this value so a
      // revert returns here instead of incorrectly returning to VERIFIED.
      previousStatus: "LOADING",
      // Preserve the original date unless the operator explicitly changes
      // it in Validate Loading; the selected date then drives analytics too.
      loadingFinalizedAt: overrideLoadingDate
        ? effectiveFinalizedAt
        : (order.loadingFinalizedAt ?? effectiveFinalizedAt),
      verifiedAt: effectiveFinalizedAt,
      updatedAt: now,
    })
    .where(and(eq(customerOrders.id, orderId), eq(customerOrders.companyId, companyId)))
    .returning();

  // V5 guard: proformaIdUsed IS NOT NULL.
  // The previous implementation issued one UPDATE per scanned bale, so a
  // 700-bale loading generated ~700 database calls. Set the exact same SOLD
  // state in one company-scoped statement instead.
  if (order.proformaIdUsed) {
    const baleIds = [
      ...new Set(bales.map((b) => Number(b.baleId)).filter((id: number) => Number.isSafeInteger(id) && id > 0)),
    ];
    if (baleIds.length > 0) {
      await tx
        .update(factoryBales)
        .set({ status: "SOLD", updatedAt: now })
        .where(and(eq(factoryBales.companyId, companyId), inArray(factoryBales.id, baleIds)));
    }
  }

  const [loadingCustomer] = await tx
    .select({ legalName: customers.legalName })
    .from(customers)
    .where(eq(customers.id, order.customerId));
  const totalValue = bales.reduce((sum: number, b) => plusMoney(sum, b.priceUsed), 0);

  await writeDaybookEntry(tx, {
    companyId,
    txDate,
    txType: "LOADING_SUBMITTED",
    referenceId: orderId,
    referenceTable: "customer_orders",
    description: `Loading submitted: ${loadingCustomer?.legalName || "Customer"}, ${bales.length} bale${bales.length !== 1 ? "s" : ""} scanned`,
    amountCurrency: totalValue,
    amountUsd: totalValue,
  });

  // Also write ORDER_VERIFIED immediately since we skip the Pending step.
  const verifyTotalValue = toMoney(updated?.grandTotal).toNumber() || totalValue;
  await tx
    .delete(factoryDaybookEntries)
    .where(
      and(
        eq(factoryDaybookEntries.companyId, companyId),
        eq(factoryDaybookEntries.txType, "ORDER_VERIFIED"),
        eq(factoryDaybookEntries.referenceId, orderId)
      )
    );
  await writeDaybookEntry(tx, {
    companyId,
    txDate,
    txType: "ORDER_VERIFIED",
    referenceId: orderId,
    referenceTable: "customer_orders",
    description: `Order verified for customer: ${loadingCustomer?.legalName || "Customer"}`,
    amountCurrency: verifyTotalValue,
    amountUsd: verifyTotalValue,
  });

  // Both actions commit together: a failure to create the next loading
  // must not leave the original container finalized without its successor.
  let nextLoading: { id: number; remainingBales: number } | null = null;
  if (createNextLoading) {
    const [created] = await tx
      .insert(customerOrders)
      .values({
        companyId,
        customerId: order.customerId,
        proformaIdUsed: order.proformaIdUsed,
        locationId: order.locationId,
        orderDate: getClientDate(req),
        status: "LOADING",
        loadingStartedAt: now,
        containerNotes: null,
      })
      .returning();
    if (!created) throw new Error("Could not create the next loading");
    // Persist the remaining-only plan BEFORE this transaction commits.
    // It is used for the next loading's progress, scan limits, and any
    // subsequent continuation. Original proforma lines stay untouched.
    await tx.insert(customerOrderExpectedLines).values(
      nextLoadingLines.map((line) => ({
        companyId,
        orderId: created.id,
        proformaId: order.proformaIdUsed,
        proformaLineId: line.proformaLineId,
        articleCode: line.articleCode,
        productName: line.productName,
        expectedQty: line.expectedQty,
      }))
    );
    nextLoading = { id: created.id, remainingBales: nextLoadingRemainingBales };
    await writeDaybookEntry(tx, {
      companyId,
      txDate: getClientDate(req),
      txType: "LOADING_CREATED",
      referenceId: created.id,
      referenceTable: "customer_orders",
      description: `Continuation of loading #${orderId} for ${loadingCustomer?.legalName || "Customer"}`,
    });
  }

  return {
    updated,
    customerName: loadingCustomer?.legalName || "customer",
    baleCount: bales.length,
    carriedOverProforma,
    nextLoading,
  };
}
