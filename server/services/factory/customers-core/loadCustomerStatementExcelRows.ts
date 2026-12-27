import { db } from "../../../db";
import { customerOrders } from "@shared/schema";
import { inArray } from "drizzle-orm";

export async function indexInvoiceDestinations(xlsxInvoiceRefIds: number[], destinationMapXlsx: Map<number, string>) {
  if (xlsxInvoiceRefIds.length > 0) {
    const xlsxOrderRows = await db
      .select({ id: customerOrders.id, destination: customerOrders.destination })
      .from(customerOrders)
      .where(inArray(customerOrders.id, xlsxInvoiceRefIds));
    for (const o of xlsxOrderRows) {
      if (o.destination) destinationMapXlsx.set(o.id, o.destination);
    }
  }
}
