import { z } from "zod";
import { checkout } from "./onlineOrders";

// Phase 2 is testable with an explicit company allowlist. Phase 4 must replace
// the non-production restriction with verified-phone checkout before rollout.
export function catalogOrderingEnabled(companyId: number, env: NodeJS.ProcessEnv = process.env) {
  return (
    (env.NODE_ENV === "test" || env.NODE_ENV === "development") &&
    env.RETAIL_ONLINE_ORDERING_ENABLED === "true" &&
    (env.RETAIL_ONLINE_ORDER_COMPANIES ?? "").split(",").map((id) => id.trim()).includes(String(companyId))
  );
}

export const publicCheckoutInput = checkout.refine(
  (order) => order.items.reduce((total, item) => total + item.quantity, 0) <= 100,
  "Maximum 100 pieces per order"
);
