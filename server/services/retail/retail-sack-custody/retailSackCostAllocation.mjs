// Exact six-decimal allocation for sack receipts and later batch movements.
// No database writes: callers must persist the result in their stock transaction.
const SCALE = 1_000_000n;

/** @param {string} value */
function toMicros(value) {
  if (typeof value !== "string" || !/^\d{1,14}(?:\.\d{1,6})?$/.test(value)) {
    throw new Error("Sack cost must be a non-negative decimal with at most six decimal places");
  }
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * SCALE + BigInt(fraction.padEnd(6, "0"));
}

/** @param {bigint} value */
function fromMicros(value) {
  return `${value / SCALE}.${(value % SCALE).toString().padStart(6, "0")}`;
}

function checkAllocationRow(row, seen) {
  if (!Number.isSafeInteger(row.rowNumber) || row.rowNumber < 2 || seen.has(row.rowNumber)) {
    throw new Error("Sack row numbers must be unique positive spreadsheet row identities");
  }
  if (!Number.isSafeInteger(row.quantity) || row.quantity < 1 || row.quantity > 100000) {
    throw new Error("Sack item quantity must be a positive integer up to 100000");
  }
  seen.add(row.rowNumber);
}

function invalidLineQuantities(line) {
  return (
    !Number.isSafeInteger(line.quantity) ||
    line.quantity < 1 ||
    !Number.isSafeInteger(line.higherCostQuantity) ||
    line.higherCostQuantity < 0 ||
    line.higherCostQuantity > line.quantity
  );
}

/**
 * Allocate the sack cost by physical piece count, not the number of rows.
 * Any residual micro-units are assigned in ascending immutable row-number order.
 * Each line stores the number of pieces assigned one additional micro-unit.
 * @param {string} totalCost
 * @param {ReadonlyArray<{rowNumber:number, quantity:number}>} lines
 */
export function allocateRetailSackCost(totalCost, lines) {
  const total = toMicros(totalCost);
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new Error("A sack requires at least one item row");
  }
  const seen = new Set();
  let quantity = 0;
  for (const row of lines) {
    checkAllocationRow(row, seen);
    quantity += row.quantity;
    if (!Number.isSafeInteger(quantity)) throw new Error("Sack quantity exceeds safe integer precision");
  }
  const floor = total / BigInt(quantity);
  let remainder = total % BigInt(quantity);
  const allocation = [...lines]
    .sort((a, b) => a.rowNumber - b.rowNumber)
    .map((row) => {
      const count = BigInt(row.quantity);
      const extra = remainder < count ? remainder : count;
      remainder -= extra;
      return {
        rowNumber: row.rowNumber,
        quantity: row.quantity,
        unitCostFloor: fromMicros(floor),
        higherCostQuantity: Number(extra),
        totalCost: fromMicros(floor * count + extra),
      };
    });
  return { totalCost: fromMicros(total), quantity, unitCostFloor: fromMicros(floor), lines: allocation };
}

/**
 * Calculate the exact cost of a contiguous range of pieces in an allocated line.
 * Persist the piece range or split it on transfer/sale; a return restores its
 * original range rather than recalculating against current average cost.
 * @param {{quantity:number,unitCostFloor:string,higherCostQuantity:number,totalCost:string}} line
 * @param {number} offset
 * @param {number} quantity
 */
export function retailSackRangeCost(line, offset, quantity) {
  if (
    invalidLineQuantities(line) ||
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(quantity) ||
    offset < 0 ||
    quantity < 1 ||
    offset > line.quantity ||
    quantity > line.quantity - offset
  ) {
    throw new Error("Invalid sack piece range");
  }
  const floor = toMicros(line.unitCostFloor);
  if (floor * BigInt(line.quantity) + BigInt(line.higherCostQuantity) !== toMicros(line.totalCost)) {
    throw new Error("Sack line allocation does not reconcile");
  }
  const extra = Math.max(0, Math.min(quantity, line.higherCostQuantity - offset));
  return fromMicros(floor * BigInt(quantity) + BigInt(extra));
}
