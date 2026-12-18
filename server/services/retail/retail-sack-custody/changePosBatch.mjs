// Extracted from ./retailSackPosAllocation.mjs
function hasExpectedPosStatus(original, disposition, saleItemId) {
  return disposition === "sale"
    ? original.status === "available"
    : original.status === "sold" && original.saleItemId === saleItemId;
}

function changedPosRange(original, offset, quantity, disposition, saleItemId) {
  const next = {
    ...original,
    offset,
    quantity,
    status: disposition === "sale" ? "sold" : disposition === "restock" ? "available" : "discarded",
  };
  if (disposition === "sale") next.saleItemId = saleItemId;
  else delete next.saleItemId;
  return next;
}

export function changePosBatch(original, list, saleItemId, disposition) {
  if (!list) return [{ ...original }];
  const result = [];
  const start = original.offset,
    end = start + original.quantity;
  let cursor = start;
  for (const c of list) {
    const a = Math.max(start, c.offset),
      b = Math.min(end, c.offset + c.quantity);
    if (a >= b) continue;
    if (
      a < cursor ||
      original.variantId !== c.variantId ||
      original.locationId !== c.locationId ||
      !hasExpectedPosStatus(original, disposition, saleItemId)
    )
      throw Error("Requested POS piece is no longer in its original sale/stock range");
    if (a > cursor) result.push({ ...original, offset: cursor, quantity: a - cursor });
    result.push(changedPosRange(original, a, b - a, disposition, saleItemId));
    cursor = b;
    c.remaining -= b - a;
  }
  if (cursor < end) result.push({ ...original, offset: cursor, quantity: end - cursor });
  return result;
}
