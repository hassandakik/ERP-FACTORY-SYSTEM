import { customerOrders } from "@shared/schema";
import { eq } from "drizzle-orm";
import { db } from "../../../db";

/** The order as saved now. The caller has already checked that it belongs to the company. */
export async function readOrder(orderId: number) {
  const [order] = await db.select().from(customerOrders).where(eq(customerOrders.id, orderId));
  return order;
}
