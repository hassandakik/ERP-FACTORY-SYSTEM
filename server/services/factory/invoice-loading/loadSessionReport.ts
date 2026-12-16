import { db } from "../../../db";

import { customerOrders, customers, factoryInvoiceLoadingSessions, factoryInvoiceLoadingBales } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { buildLoadingSummary } from "../../../routes/factory/invoice-loading/_helpers";
export async function loadSessionReport(sessionId: number, companyId: number) {
  const [session] = await db
    .select()
    .from(factoryInvoiceLoadingSessions)
    .where(
      and(eq(factoryInvoiceLoadingSessions.id, sessionId), eq(factoryInvoiceLoadingSessions.companyId, companyId))
    );

  if (!session) return null;

  const [sessionBales, invoice, invoiceSummary] = await Promise.all([
    db
      .select()
      .from(factoryInvoiceLoadingBales)
      .where(
        and(eq(factoryInvoiceLoadingBales.sessionId, sessionId), eq(factoryInvoiceLoadingBales.companyId, companyId))
      )
      .orderBy(factoryInvoiceLoadingBales.scannedAt),
    db
      .select({
        invoiceNumber: customerOrders.invoiceNumber,
        orderDate: customerOrders.orderDate,
        customerName: customers.legalName,
        containerNumber: customerOrders.containerNumber,
        destination: customerOrders.destination,
      })
      .from(customerOrders)
      .leftJoin(customers, eq(customerOrders.customerId, customers.id))
      .where(eq(customerOrders.id, session.invoiceId))
      .then((r) => r[0]),
    buildLoadingSummary(session.invoiceId, companyId, sessionId),
  ]);

  return { session, sessionBales, invoice, invoiceSummary };
}
