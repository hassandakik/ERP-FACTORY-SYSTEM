import { describe, expect, it } from "vitest";
import {
  prepareRetailCartPricing,
  roundRetailMoney,
  type RetailLinePricingInput,
  type RetailOrderDiscountInput,
} from "../server/services/retail/retail-pricing/prepareRetailCartPricing";
import {
  allocateWholeUnitsByWeight,
  classificationMultiplier,
  classificationPriority,
  parseQuantity,
} from "../server/services/smart-target-mix/allocateWholeUnitsByWeight";

const noTax = { enabled: false, rate: 0, inclusive: false };
const line = (change: Partial<RetailLinePricingInput> = {}): RetailLinePricingInput => ({
  variantId: 1,
  quantity: 1,
  listUnitPrice: 10,
  ...change,
});
const price = (
  change: Partial<RetailLinePricingInput> = {},
  order: RetailOrderDiscountInput | null = null,
  tax = noTax
) => prepareRetailCartPricing([line(change)], order, tax);

describe("retail cart pricing", () => {
  it.each<[string, () => unknown, string]>([
    ["an empty cart", () => prepareRetailCartPricing([], null, noTax), "At least one line"],
    [
      "a full tax rate",
      () => price({}, null, { enabled: true, rate: 1, inclusive: false }),
      "Tax rate must be between",
    ],
    [
      "a negative tax rate",
      () => price({}, null, { enabled: true, rate: -0.1, inclusive: false }),
      "Tax rate must be between",
    ],
    [
      "a tax rate that is no number",
      () => price({}, null, { ...noTax, enabled: true, rate: NaN }),
      "Tax rate must be a finite",
    ],
    ["a zero quantity", () => price({ quantity: 0 }), "Quantity must be greater"],
    ["a negative price", () => price({ listUnitPrice: -1 }), "List unit price cannot be negative"],
    ["a zero override", () => price({ priceOverride: 0 }), "Price override must be greater"],
    [
      "an override with a discount",
      () => price({ priceOverride: 5, discountType: "fixed", discountValue: 1 }),
      "cannot be combined",
    ],
    ["a zero line discount", () => price({ discountType: "fixed" }), "Discount value must be greater"],
    [
      "a line discount above 100%",
      () => price({ discountType: "percent", discountValue: 101 }),
      "Discount percent cannot",
    ],
    [
      "a promotion above 100%",
      () => price({ promotion: { id: 1, discountType: "percent", value: 101 } }),
      "Promotion percent cannot",
    ],
    ["a zero sale discount", () => price({}, { type: "fixed", value: 0 }), "Sale discount value must be greater"],
    ["a sale discount above 100%", () => price({}, { type: "percent", value: 101 }), "Sale discount percent cannot"],
    [
      "a sale discount that is no number",
      () => price({}, { type: "fixed", value: NaN }),
      "Sale discount value must be a finite",
    ],
    ["an endless amount", () => roundRetailMoney(Infinity), "must be a finite number"],
  ])("refuses %s", (_name, run, message) => {
    expect(run).toThrow(message);
  });
  it("applies a promotion before the line discount", () => {
    const [percent] = price({
      promotion: { id: 1, discountType: "percent", value: 10 },
      discountType: "fixed",
      discountValue: 1.8,
    }).working;
    expect(percent).toMatchObject({ netCents: 720, promotionAmountCents: 100, manualDiscountPercent: 20 });
    const [free] = price({
      promotion: { id: 1, discountType: "fixed", value: 50 },
      discountType: "fixed",
      discountValue: 1,
    }).working;
    expect(free).toMatchObject({ netCents: 0, promotionAmountCents: 1000, manualDiscountPercent: 0 });
  });
  it("ignores a promotion without value and one on an overridden price", () => {
    expect(price({ promotion: { id: 1, discountType: "fixed", value: 0 } }).working[0]).toMatchObject({
      promotion: null,
      untouched: true,
      netCents: 1000,
    });
    const promotion = { id: 1, discountType: "fixed" as const, value: 2 };
    expect(price({ priceOverride: 8, promotion }).working[0]).toMatchObject({ netCents: 800, promotionAmountCents: 0 });
  });
  it("shares a sale discount to the cent and never below zero", () => {
    const cart = [line(), line({ variantId: 2 }), line({ variantId: 3 })];
    const shared = prepareRetailCartPricing(cart, { type: "fixed", value: 1 }, noTax);
    expect(shared.working.map((l) => l.netCents)).toEqual([966, 967, 967]);
    const whole = prepareRetailCartPricing(cart, { type: "fixed", value: 99 }, noTax);
    expect(whole.orderDiscountCents).toBe(3000);
    expect(whole.working.map((l) => l.netCents)).toEqual([0, 0, 0]);
    const free = price({ listUnitPrice: 0 }, { type: "percent", value: 10 });
    expect(free.orderDiscountCents).toBe(0);
  });
  it("rounds away from zero on both sides", () => {
    expect([roundRetailMoney(1.005), roundRetailMoney(-1.005), roundRetailMoney(2.34567, 3)]).toEqual([
      1.01, -1.01, 2.346,
    ]);
  });
});

describe("whole unit allocation", () => {
  const input = (id: string, capacity: number, weight: number, priority?: number) => ({
    id,
    capacity,
    weight,
    priority,
  });
  it("fills one by one by priority when no item has a weight", () => {
    const result = allocateWholeUnitsByWeight([input("a", 5, 0, 2), input("b", 1, Number.NaN, 1), input("c", 0, 9)], 4);
    expect([...result]).toEqual([
      ["a", 3],
      ["b", 1],
    ]);
  });
  it("stops at total capacity and allocates nothing for nothing", () => {
    expect([...allocateWholeUnitsByWeight([input("a", 2, 1), input("b", 3, 5)], 100).values()]).toEqual([2, 3]);
    expect([...allocateWholeUnitsByWeight([input("a", 2, 1)], 0)]).toEqual([["a", 0]]);
    expect(allocateWholeUnitsByWeight([], 5).size).toBe(0);
  });
  it("ranks and weighs each sales class", () => {
    const classes = [
      "strong_seller",
      "good_seller",
      "normal_seller",
      "slow_seller",
      "overstocked",
      "no_recent_sales",
    ] as const;
    expect(classes.map(classificationPriority)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(classes.map(classificationMultiplier)).toEqual([1.25, 1, 0.75, 0.35, 0, 0]);
    expect([parseQuantity(undefined), parseQuantity("x"), parseQuantity("3.5")]).toEqual([0, 0, 3.5]);
  });
});
