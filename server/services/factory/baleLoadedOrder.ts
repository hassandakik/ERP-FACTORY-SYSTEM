import { customerOrderBales, customerOrders, customers } from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import { db } from "../../db";

/** The live outbound order a bale is loaded on. Soft-deleted orders are historical records and never make a bale look loaded. */
export async function findBaleOrder(referenceNumber: string, companyId: number, bookingInfoVisible: boolean) {
  // Check if this bale is in a non-deleted outbound order.
  // Soft-deleted orders are historical records only and must not make a bale look loaded.
  const [directOrderBale] = await db
    .select({
      orderId: customerOrderBales.orderId,
      status: customerOrders.status,
      invoiceNumber: customerOrders.invoiceNumber,
      orderDate: customerOrders.orderDate,
      containerNumber: customerOrders.containerNumber,
      shippingCompany: customerOrders.shippingCompany,
      containerNotes: customerOrders.containerNotes,
      destination: customerOrders.destination,
      bookingInfo: customerOrders.bookingInfo,
      loadingStartedAt: customerOrders.loadingStartedAt,
      loadingFinalizedAt: customerOrders.loadingFinalizedAt,
      grandTotal: customerOrders.grandTotal,
      totalQtyBales: customerOrders.totalQtyBales,
      customerName: customers.legalName,
      priceUsed: customerOrderBales.priceUsed,
      baleWeight: customerOrderBales.weight,
      scannedBy: customerOrderBales.scannedBy,
    })
    .from(customerOrderBales)
    .innerJoin(customerOrders, eq(customerOrderBales.orderId, customerOrders.id))
    .leftJoin(customers, eq(customerOrders.customerId, customers.id))
    .where(
      and(
        sql`LOWER(TRIM(${customerOrderBales.baleReference})) = LOWER(TRIM(${referenceNumber}))`,
        eq(customerOrders.companyId, companyId),
        isNull(customerOrders.deletedAt)
      )
    )
    .orderBy(
      sql`CASE ${customerOrders.status}
            WHEN 'FINALIZED' THEN 0 WHEN 'SOLD' THEN 1
            WHEN 'DISPATCHED' THEN 2 WHEN 'VERIFIED' THEN 3
            WHEN 'PENDING_VERIFICATION' THEN 4 WHEN 'LOADING' THEN 5 WHEN 'DRAFT' THEN 6
            ELSE 9 END`
    )
    .limit(1);
  let directLoadedOnOrder = null;
  if (directOrderBale) {
    directLoadedOnOrder = {
      ...directOrderBale,
      bookingInfo: bookingInfoVisible ? directOrderBale.bookingInfo : null,
      canViewBookingInfo: bookingInfoVisible,
    };
  }
  return directLoadedOnOrder;
}
