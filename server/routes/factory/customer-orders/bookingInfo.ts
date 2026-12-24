import { customerOrders } from "@shared/schema";
import { eq } from "drizzle-orm";
import { db } from "../../../db";

/**
 * Booking Info is a private customer-order field: only Admin, Owner and
 * Developer see it in order listings, and it is free text of bounded length.
 */
const BOOKING_INFO_VIEWER_ROLES = ["admin", "owner", "developer"];
const BOOKING_INFO_MAX_LENGTH = 2000;

export function canViewBookingInfo(session: { currentRole?: string | null; role?: string | null }): boolean {
  const role = (session.currentRole || session.role || "").toLowerCase();
  return BOOKING_INFO_VIEWER_ROLES.includes(role);
}

export function isValidBookingInfo(value: unknown): value is string {
  return typeof value === "string" && value.length <= BOOKING_INFO_MAX_LENGTH;
}

/** Sent, but not text of an allowed length. */
export const isRefusedBookingInfo = (value: unknown) => value !== undefined && !isValidBookingInfo(value);

const PRIVATE_FIELDS = ["bookingInfo", "agentName"];
/** Where an answer carries whole orders besides itself. */
const NESTED_ORDERS = ["order", "nextLoading"];

/** An answer that carries a whole order, with its private fields blanked for everyone who may not see them. */
export function orderAnswer<T>(session: Parameters<typeof canViewBookingInfo>[0], body: T): T {
  if (!body || typeof body !== "object" || canViewBookingInfo(session)) return body;
  const hidden: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (PRIVATE_FIELDS.includes(key)) hidden[key] = null;
    if (NESTED_ORDERS.includes(key)) hidden[key] = orderAnswer(session, value);
  }
  return { ...body, ...hidden };
}

/** An order as saved now, for an answer to this session. */
export async function readOrderAnswer(session: Parameters<typeof canViewBookingInfo>[0], orderId: number) {
  const [order] = await db.select().from(customerOrders).where(eq(customerOrders.id, orderId));
  return orderAnswer(session, order);
}
