import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOrder, changeQuantity, countItems, reconcileCart, retryPayload } from "../client/public/catalog/catalog-cart.mjs";

const product = (variant, available = true, availableQuantity = available ? 100 : 0) => ({ variant, available, availableQuantity, name: "Top", size: "L", color: "Black" });
const fields = { name: " Buyer ", phone: "+96170123456", area: " Beirut ", fulfillment: "pickup", address: "unused", notes: "" };

test("cart counts whole variant quantities, limits totals and never adds unavailable products", () => {
  const cart = new Map();
  assert.equal(changeQuantity(cart, product(2), 2), true);
  assert.equal(changeQuantity(cart, product(3), 1), true);
  assert.equal(changeQuantity(cart, product(3, false), 1), false);
  assert.equal(changeQuantity(cart, product(3), 0.5), false);
  assert.equal(changeQuantity(cart, product(2), 98), false);
  assert.equal(countItems(cart), 3);
  assert.equal(changeQuantity(cart, product(3), -1), true);
  assert.equal(cart.has(3), false);
});

test("live refresh preserves unavailable requested quantities for explicit review", () => {
  const cart = new Map();
  changeQuantity(cart, product(1), 2);
  changeQuantity(cart, product(2), 1);
  reconcileCart(cart, [product(1, false)]);
  assert.equal(cart.get(1).item.available, false);
  assert.equal(cart.get(2).item.available, false);
  assert.equal(countItems(cart), 3);
  assert.equal(changeQuantity(cart, cart.get(1).item, -1), true);
  reconcileCart(cart, [product(1)]);
  assert.equal(cart.get(1).item.available, true);
});

test("payload is canonical, omits pickup address and retains the same uncertain request", () => {
  const cart = new Map();
  changeQuantity(cart, product(2), 1);
  changeQuantity(cart, product(1), 2);
  const original = buildOrder(cart, fields, "first");
  assert.deepEqual(original, { requestId: "first", name: "Buyer", phone: "+96170123456", area: "Beirut",
    fulfillment: "pickup", items: [{ variantId: 1, quantity: 2 }, { variantId: 2, quantity: 1 }] });
  const next = buildOrder(cart, { ...fields, fulfillment: "delivery", address: " Street " }, "second");
  assert.equal(next.address, "Street");
  assert.equal(retryPayload(original, next), original);
  assert.equal(retryPayload(null, next), next);
});

test("cart caps each variant at the latest available quantity", () => {
  const cart = new Map();
  assert.equal(changeQuantity(cart, product(1, true, 2), 2), true);
  assert.equal(changeQuantity(cart, product(1, true, 2), 1), false);
  reconcileCart(cart, [product(1, true, 1)]);
  assert.equal(changeQuantity(cart, cart.get(1).item, 1), false);
  assert.equal(changeQuantity(cart, cart.get(1).item, -1), true);
  assert.equal(cart.get(1).quantity, 1);
  assert.equal(changeQuantity(cart, { variant: 2, available: true }, 1), false);
});
