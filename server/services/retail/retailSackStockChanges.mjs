// An ordinary stock operation changes *physical identities*, not a fresh FIFO
// selection at the destination. Inputs are the exact ranges chosen under lock.
export function applyPhysicalRangeChange(batches, selection, change) {
  if (!["transfer", "dispatch", "receive", "discard"].includes(change.kind))
    throw Error("Unknown physical movement");
  if (
    change.kind !== "discard" &&
    ![change.locationId, change.accountId, change.operationId].every(
      (x) => Number.isSafeInteger(x) && x > 0,
    )
  )
    throw Error("Invalid transfer identity");
  const output = [],
    used = new Map();
  for (const r of batches) {
    const end = r.offset + r.quantity;
    let cursor = r.offset;
    const relevant = selection
      .filter(
        (x) =>
          x.sackId === r.sackId &&
          x.rowNumber === r.rowNumber &&
          x.offset < end &&
          x.offset + x.quantity > r.offset,
      )
      .sort((a, b) => a.offset - b.offset);
    for (const x of relevant) {
      if (
        !Number.isSafeInteger(x.offset) ||
        x.offset < 0 ||
        !Number.isSafeInteger(x.quantity) ||
        x.quantity < 1
      )
        throw Error("Invalid selected stock interval");
      const a = Math.max(x.offset, r.offset),
        b = Math.min(x.offset + x.quantity, end);
      if (
        a < cursor ||
        (change.kind === "receive"
          ? r.status !== "in_transit" ||
            r.transferOperationId !== change.dispatchId
          : r.status !== "available") ||
        x.variantId !== r.variantId ||
        x.locationId !== r.locationId
      )
        throw Error("Stock no longer matches the selected piece range");
      if (a > cursor)
        output.push({ ...r, offset: cursor, quantity: a - cursor });
      if (change.kind !== "discard") {
        if (r.locationId === change.locationId)
          throw Error("Choose a different stock destination");
        output.push({
          ...r,
          offset: a,
          quantity: b - a,
          locationId:
            change.kind === "dispatch" ? r.locationId : change.locationId,
          status: change.kind === "dispatch" ? "in_transit" : "available",
          inventoryAccountId: change.accountId,
          transferOperationId: change.operationId,
        });
      } else
        output.push({ ...r, offset: a, quantity: b - a, status: "discarded" });
      used.set(x, (used.get(x) ?? 0) + (b - a));
      cursor = b;
    }
    if (cursor < end)
      output.push({ ...r, offset: cursor, quantity: end - cursor });
  }
  if (selection.some((x) => used.get(x) !== x.quantity))
    throw Error("Original stock range is missing");
  return output;
}
