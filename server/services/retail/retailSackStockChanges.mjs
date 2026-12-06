function validatePhysicalChange(change) {
  if (!["transfer", "dispatch", "receive", "discard"].includes(change.kind)) throw Error("Unknown physical movement");
  if (
    change.kind !== "discard" &&
    ![change.locationId, change.accountId, change.operationId].every((x) => Number.isSafeInteger(x) && x > 0)
  )
    throw Error("Invalid transfer identity");
}

function overlappingPieces(selection, r, end) {
  return selection
    .filter(
      (x) => x.sackId === r.sackId && x.rowNumber === r.rowNumber && x.offset < end && x.offset + x.quantity > r.offset
    )
    .sort((a, b) => a.offset - b.offset);
}

function validateSelectedInterval(x) {
  if (!Number.isSafeInteger(x.offset) || x.offset < 0 || !Number.isSafeInteger(x.quantity) || x.quantity < 1)
    throw Error("Invalid selected stock interval");
}

function canMovePiece(r, x, change) {
  const ready =
    change.kind === "receive"
      ? r.status === "in_transit" && r.transferOperationId === change.dispatchId
      : r.status === "available";
  return ready && x.variantId === r.variantId && x.locationId === r.locationId;
}

function movedRange(r, offset, quantity, change) {
  if (change.kind === "discard") return { ...r, offset, quantity, status: "discarded" };
  if (r.locationId === change.locationId) throw Error("Choose a different stock destination");
  return {
    ...r,
    offset,
    quantity,
    locationId: change.kind === "dispatch" ? r.locationId : change.locationId,
    status: change.kind === "dispatch" ? "in_transit" : "available",
    inventoryAccountId: change.accountId,
    transferOperationId: change.operationId,
  };
}

function applyBatchChange(r, selection, change, used) {
  const output = [];
  const end = r.offset + r.quantity;
  let cursor = r.offset;
  for (const x of overlappingPieces(selection, r, end)) {
    validateSelectedInterval(x);
    const a = Math.max(x.offset, r.offset),
      b = Math.min(x.offset + x.quantity, end);
    if (a < cursor || !canMovePiece(r, x, change)) throw Error("Stock no longer matches the selected piece range");
    if (a > cursor) output.push({ ...r, offset: cursor, quantity: a - cursor });
    output.push(movedRange(r, a, b - a, change));
    used.set(x, (used.get(x) ?? 0) + (b - a));
    cursor = b;
  }
  if (cursor < end) output.push({ ...r, offset: cursor, quantity: end - cursor });
  return output;
}

// An ordinary stock operation changes *physical identities*, not a fresh FIFO
// selection at the destination. Inputs are the exact ranges chosen under lock.
export function applyPhysicalRangeChange(batches, selection, change) {
  validatePhysicalChange(change);
  const used = new Map();
  const output = batches.flatMap((r) => applyBatchChange(r, selection, change, used));
  if (selection.some((x) => used.get(x) !== x.quantity)) throw Error("Original stock range is missing");
  return output;
}
