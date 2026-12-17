import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { catalogOrderingEnabled, publicCheckoutInput } from "../server/services/retail/catalogCheckout";

const valid = () => ({
  requestId: randomUUID(),
  name: "Test Customer",
  phone: "+96170123456",
  area: "Beirut",
  fulfillment: "pickup",
  items: [{ variantId: 1, quantity: 2 }],
});

describe("catalog guest checkout boundaries", () => {
  it("is off by default and production requires explicit opt-in and verification configuration", () => {
    const enabled = {
      RETAIL_ONLINE_ORDERING_ENABLED: "true",
      RETAIL_ONLINE_ORDER_COMPANIES: "1, 2",
      RETAIL_ONLINE_OTP_ENABLED: "true",
      RETAIL_ONLINE_OTP_SECRET: "test-".repeat(8),
      RETAIL_ONLINE_OTP_INSTANCE_ID: "1234567890",
    };
    expect(catalogOrderingEnabled(1, {})).toBe(false);
    expect(catalogOrderingEnabled(1, { ...enabled, NODE_ENV: "production" })).toBe(false);
    expect(catalogOrderingEnabled(1, { ...enabled, NODE_ENV: "test" })).toBe(true);
    expect(
      catalogOrderingEnabled(1, { ...enabled, NODE_ENV: "production", RETAIL_ONLINE_PRODUCTION_ENABLED: "true" })
    ).toBe(true);
    expect(catalogOrderingEnabled(1, { ...enabled, NODE_ENV: "test", RETAIL_ONLINE_OTP_SECRET: "" })).toBe(false);
    expect(catalogOrderingEnabled(3, { ...enabled, NODE_ENV: "test" })).toBe(false);
  });

  it("accepts a valid order and rejects cross-tenant overrides, nonpositive or excessive quantities", () => {
    expect(publicCheckoutInput.safeParse(valid()).success).toBe(true);
    expect(publicCheckoutInput.safeParse({ ...valid(), companyId: 2 }).success).toBe(false);
    expect(publicCheckoutInput.safeParse({ ...valid(), items: [{ variantId: 1, quantity: 0 }] }).success).toBe(false);
    expect(publicCheckoutInput.safeParse({ ...valid(), items: [{ variantId: 1, quantity: 101 }] }).success).toBe(false);
    expect(
      publicCheckoutInput.safeParse({
        ...valid(),
        items: [
          { variantId: 1, quantity: 51 },
          { variantId: 2, quantity: 50 },
        ],
      }).success
    ).toBe(false);
  });

  it("requires an international phone, a delivery address and unique variants", () => {
    expect(publicCheckoutInput.safeParse({ ...valid(), phone: "70123456" }).success).toBe(false);
    expect(publicCheckoutInput.safeParse({ ...valid(), fulfillment: "delivery" }).success).toBe(false);
    expect(
      publicCheckoutInput.safeParse({
        ...valid(),
        items: [
          { variantId: 1, quantity: 1 },
          { variantId: 1, quantity: 1 },
        ],
      }).success
    ).toBe(false);
  });
});
