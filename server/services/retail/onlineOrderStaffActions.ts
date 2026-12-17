import { pool } from "../../db";
import type { StaffOrderQuery } from "@shared/retailOnlineOrderStaffContract";
import { readOnlineOrderInbox } from "./onlineOrderStaffInbox";
import { decideOnlineOrder } from "./onlineOrders";

/** Staff inbox page for the active retail company, read on the application pool. */
export function readStaffOnlineOrderInbox(companyId: number, filter: StaffOrderQuery) {
  return readOnlineOrderInbox(pool, companyId, filter);
}

/** Records a staff decision on an online order in its own pool transaction. */
export function decideStaffOnlineOrder(
  companyId: number,
  orderId: string,
  actorUserId: string,
  decision: "approved" | "rejected" | "cancelled",
  reason?: string
) {
  return decideOnlineOrder(pool, companyId, orderId, actorUserId, decision, reason);
}
