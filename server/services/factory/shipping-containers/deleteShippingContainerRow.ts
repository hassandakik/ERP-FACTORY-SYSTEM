import { db } from "../../../db";
import {
  factoryShippingContainerRows,
  customerOrders,
  customerOrderBales,
  factoryBales,
  factoryShippingContainerDocuments,
} from "@shared/schema";
import { and, eq } from "drizzle-orm";

interface DeleteShippingContainerRowInput {
  id: number;
  companyId: number;
}

export function deleteShippingContainerRow({ id, companyId }: DeleteShippingContainerRowInput) {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: factoryShippingContainerRows.id,
        customerOrderId: factoryShippingContainerRows.customerOrderId,
      })
      .from(factoryShippingContainerRows)
      .where(and(eq(factoryShippingContainerRows.id, id), eq(factoryShippingContainerRows.companyId, companyId)));
    if (!existing) throw new Error("Row not found");

    // If the linked customer order is in LOADING state, restore bales to stock
    // and move the order back to DRAFT so they are no longer counted as loading.
    const [order] = await tx
      .select({
        id: customerOrders.id,
        status: customerOrders.status,
        proformaIdUsed: customerOrders.proformaIdUsed,
      })
      .from(customerOrders)
      .where(eq(customerOrders.id, existing.customerOrderId));

    if (order && order.status === "LOADING") {
      const bales = await tx
        .select({ baleId: customerOrderBales.baleId })
        .from(customerOrderBales)
        .where(eq(customerOrderBales.orderId, order.id));

      // Legacy orders mark bales RESERVED_FOR_ORDER; V5 keeps them IN_STOCK already.
      if (!order.proformaIdUsed && bales.length > 0) {
        for (const b of bales) {
          await tx
            .update(factoryBales)
            .set({ status: "IN_STOCK", updatedAt: new Date() })
            .where(and(eq(factoryBales.id, b.baleId), eq(factoryBales.status, "RESERVED_FOR_ORDER")));
        }
      }

      // Move the order back to DRAFT so it no longer contributes to the
      // "loading" deduction in stock availability calculations.
      await tx
        .update(customerOrders)
        .set({ status: "DRAFT", updatedAt: new Date() })
        .where(eq(customerOrders.id, order.id));
    }

    // Remove attached documents first (FK constraint), then the row itself.
    await tx.delete(factoryShippingContainerDocuments).where(eq(factoryShippingContainerDocuments.scrId, id));

    await tx.delete(factoryShippingContainerRows).where(eq(factoryShippingContainerRows.id, id));
  });
}
