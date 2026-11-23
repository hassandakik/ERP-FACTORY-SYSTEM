// Extracted from ./phase9StockTransferWorkflowEnvelope.mjs

const QUANTITY = /^(?:0|[1-9][0-9]{0,14})\.[0-9]{3}$/;

const MAX_REF = 2147483647;

export const MAX_LINES = 500;

export function ref(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= MAX_REF;
}

export function plainObject(value, fields) {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).sort().join(",") === [...fields].sort().join(",")
  );
}

const SNAPSHOT_LINE_FIELDS = ["quantity", "sourceLocationId", "stockItemId"];

export function snapshotKey(line) {
  return `${line.sourceLocationId}:${line.stockItemId}:${line.quantity}`;
}

/** The transfer as the factory saw it: destination, lifecycle flags and lines (sorted). */
export function snapshot(value) {
  if (
    !plainObject(value, ["destinationLocationId", "inventoryApplied", "lines", "optional"]) ||
    !ref(value.destinationLocationId) ||
    typeof value.inventoryApplied !== "boolean" ||
    typeof value.optional !== "boolean" ||
    !Array.isArray(value.lines) ||
    value.lines.length > MAX_LINES
  ) {
    return null;
  }
  const lines = [];
  for (const line of value.lines) {
    if (
      !plainObject(line, SNAPSHOT_LINE_FIELDS) ||
      !ref(line.sourceLocationId) ||
      !ref(line.stockItemId) ||
      typeof line.quantity !== "string" ||
      !QUANTITY.test(line.quantity)
    ) {
      return null;
    }
    lines.push({ sourceLocationId: line.sourceLocationId, stockItemId: line.stockItemId, quantity: line.quantity });
  }
  const sorted = [...lines].sort((a, b) => (snapshotKey(a) < snapshotKey(b) ? -1 : 1));
  if (sorted.some((line, index) => snapshotKey(line) !== snapshotKey(lines[index]))) return null;
  return {
    destinationLocationId: value.destinationLocationId,
    optional: value.optional,
    inventoryApplied: value.inventoryApplied,
    lines,
  };
}
