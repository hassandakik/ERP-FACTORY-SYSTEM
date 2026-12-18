import { pool } from "../../db";
import type { StaffOrderQuery } from "@shared/retailOnlineOrderStaffContract";
import { readOnlineOrderInbox } from "./onlineOrderStaffInbox";
import { decideOnlineOrder } from "./onlineOrders";

/** Staff online-order inbox and decisions on the shared pool (routes/retailOnlineOrderStaffRoutes.ts). */
export function readStaffOnlineOrderInbox(companyId: number, filter: StaffOrderQuery) {
  return readOnlineOrderInbox(pool, companyId, filter);
}

export function decideStaffOnlineOrder(
  companyId: number,
  orderId: string,
  actor: string,
  decision: Parameters<typeof decideOnlineOrder>[4],
  reason?: string
) {
  return decideOnlineOrder(pool, companyId, orderId, actor, decision, reason);
}
