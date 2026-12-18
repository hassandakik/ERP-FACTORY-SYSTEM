import { pool } from "../../db";
import * as verification from "./onlineOrderPhoneVerification";
import * as staff from "./onlineOrderStaffInbox";
import * as orders from "./onlineOrders";

export const requestOrderPhoneCode = verification.requestOrderPhoneCode.bind(null, pool);
export const reserveVerifiedOnlineOrder = verification.reserveVerifiedOnlineOrder.bind(null, pool);
export const readOnlineOrderInbox = staff.readOnlineOrderInbox.bind(null, pool);
export const decideOnlineOrder = orders.decideOnlineOrder.bind(null, pool);
