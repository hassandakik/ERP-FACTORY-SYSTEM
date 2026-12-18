import { checkout } from "./onlineOrders";
import { otpConfiguration } from "./onlineOrderOtpConfiguration";

// Verified phone checkout remains default-off; production requires a separate explicit rollout flag.
export function catalogOrderingEnabled(companyId: number, env: NodeJS.ProcessEnv = process.env) {
  return (
    (env.NODE_ENV === "test" ||
      env.NODE_ENV === "development" ||
      (env.NODE_ENV === "production" && env.RETAIL_ONLINE_PRODUCTION_ENABLED === "true")) &&
    !!otpConfiguration(env) &&
    env.RETAIL_ONLINE_ORDERING_ENABLED === "true" &&
    (env.RETAIL_ONLINE_ORDER_COMPANIES ?? "")
      .split(",")
      .map((id) => id.trim())
      .includes(String(companyId))
  );
}

export const publicCheckoutInput = checkout.refine(
  (order) => order.items.reduce((total, item) => total + item.quantity, 0) <= 100,
  "Maximum 100 pieces per order"
);
