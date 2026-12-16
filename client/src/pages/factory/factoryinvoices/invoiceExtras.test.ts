import { expect, it } from "vitest";
import { invoiceExtrasTotal } from "./invoiceCalculations";

const order = { freightAmount: "10.10", otherChargesTotal: "138.00" };

it("includes the posted trip total once alongside parent charges", () => {
  expect(invoiceExtrasTotal([{ ...order, tripChargesTotal: "20.20" }])).toBe(168.3);
});

it("sums grouped orders in cents and supports orders without trip finance", () => {
  expect(invoiceExtrasTotal([order, { ...order, tripChargesTotal: "0.01" }])).toBe(296.21);
  expect(invoiceExtrasTotal([{ freightAmount: "0", otherChargesTotal: "0" }])).toBe(0);
});
