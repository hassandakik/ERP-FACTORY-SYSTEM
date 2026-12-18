export const MAX_PIECES = 100;

export function itemLabel(item) {
  return [item.name, item.color === "Default" ? "" : item.color, item.size].filter(Boolean).join(" · ");
}

export function countItems(cart) {
  return [...cart.values()].reduce((sum, row) => sum + row.quantity, 0);
}

// Missing quantity is treated as unavailable for ordering (fail closed).
export function availablePieces(item) {
  return item.available && Number.isSafeInteger(item.availableQuantity) && item.availableQuantity > 0 ? item.availableQuantity : 0;
}

export function changeQuantity(cart, item, delta) {
  const current = cart.get(item.variant)?.quantity || 0;
  const quantity = current + delta;
  if (!Number.isInteger(delta) || quantity < 0 || countItems(cart) + delta > MAX_PIECES) return false;
  if (delta > 0 && quantity > availablePieces(item)) return false;
  if (quantity === 0) cart.delete(item.variant);
  else cart.set(item.variant, { item, quantity });
  return true;
}

export function reconcileCart(cart, products) {
  const latest = new Map(products.map(item => [item.variant, item]));
  for (const [id, row] of cart) {
    row.item = latest.get(id) || { ...row.item, available: false, availableQuantity: 0 };
  }
}

export function buildOrder(cart, fields, requestId) {
  return {
    requestId,
    name: fields.name.trim(),
    phone: fields.phone.trim(),
    area: fields.area.trim(),
    fulfillment: fields.fulfillment,
    ...(fields.fulfillment === "delivery" ? { address: fields.address.trim() } : {}),
    ...(fields.notes.trim() ? { notes: fields.notes.trim() } : {}),
    items: [...cart.values()].map(({ item, quantity }) => ({ variantId: item.variant, quantity }))
      .sort((a, b) => a.variantId - b.variantId),
  };
}

export function retryPayload(previous, order) {
  if (!previous) return order;
  // A lost response may have committed successfully. Only retry that exact
  // request until its result is known.
  return previous;
}
