// Pure stock-range movement planner. Caller must lock and persist all ranges,
// validate company ownership and post accounting in the same transaction.
// The caller supplies company-scoped ranges only; no database access here.
// FIFO order uses immutable sack receipt IDs and original line offsets.
const validId = (n) => Number.isSafeInteger(n) && n > 0;
function verifyCommand(command) {
  if (!validId(command.quantity) || !validId(command.variantId) || !validId(command.locationId)) {
    throw new Error("Invalid sack movement quantity, variant or location");
  }
  const moves = ["offload", "transfer", "sale", "return", "discard"];
  if (!moves.includes(command.type)) throw new Error("Unsupported sack movement");
  if (
    ["offload", "transfer"].includes(command.type) &&
    (!validId(command.toLocationId) || command.toLocationId === command.locationId)
  ) {
    throw new Error("A different destination location is required");
  }
  if (["sale", "return"].includes(command.type) && !validId(command.saleItemId)) {
    throw new Error("Sale item identity is required");
  }
}

function verifySavedRange(r) {
  if (
    ![r.sackId, r.rowNumber, r.variantId, r.locationId, r.quantity].every(validId) ||
    !Number.isSafeInteger(r.offset) ||
    r.offset < 0 ||
    !Number.isSafeInteger(r.offset + r.quantity) ||
    !["receiving", "available", "sold", "discarded", "in_transit"].includes(r.status) ||
    (r.status === "sold" && !validId(r.saleItemId))
  ) {
    throw new Error("Invalid persisted sack range");
  }
}

function orderedRanges(ranges) {
  const sorted = ranges
    .map((r) => ({ ...r }))
    .sort((a, b) => a.sackId - b.sackId || a.rowNumber - b.rowNumber || a.offset - b.offset);
  const last = new Map();
  for (const r of sorted) {
    verifySavedRange(r);
    const key = `${r.sackId}:${r.rowNumber}`;
    const old = last.get(key);
    if (old && (old.offset + old.quantity > r.offset || old.variantId !== r.variantId)) {
      throw new Error("Overlapping ranges or inconsistent variant provenance");
    }
    last.set(key, r);
  }
  return sorted;
}

function matchesMovement(range, command, requiredStatus) {
  return (
    range.status === requiredStatus &&
    range.variantId === command.variantId &&
    range.locationId === command.locationId &&
    (command.sackId === undefined || range.sackId === command.sackId) &&
    (command.rowNumber === undefined || range.rowNumber === command.rowNumber) &&
    (command.type !== "return" || range.saleItemId === command.saleItemId)
  );
}

function moveRange(range, taken, command) {
  const next = { ...range, quantity: taken };
  if (command.type === "offload" || command.type === "transfer") {
    next.locationId = command.toLocationId;
    next.status = "available";
  } else if (command.type === "sale") {
    next.status = "sold";
    next.saleItemId = command.saleItemId;
  } else if (command.type === "return") {
    next.status = "available";
    delete next.saleItemId;
  } else {
    next.status = "discarded";
    delete next.saleItemId;
  }
  return next;
}

export function transitionRetailSackRanges(ranges, command) {
  verifyCommand(command);
  const sorted = orderedRanges(ranges);
  const requiredStatus = command.type === "offload" ? "receiving" : command.type === "return" ? "sold" : "available";
  let remaining = command.quantity;
  const output = [],
    moved = [];
  for (const range of sorted) {
    const matches = matchesMovement(range, command, requiredStatus);
    if (!matches || remaining === 0) {
      output.push(range);
      continue;
    }
    const taken = Math.min(range.quantity, remaining);
    const next = moveRange(range, taken, command);
    output.push(next);
    moved.push(next);
    if (taken < range.quantity)
      output.push({ ...range, offset: range.offset + taken, quantity: range.quantity - taken });
    remaining -= taken;
  }
  if (remaining !== 0) throw new Error("Insufficient matching sack stock");
  return { ranges: output, moved };
}
