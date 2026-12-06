/** Exact read-only location projection. The caller validates complete sack coverage
 * and attaches the original saved item descriptors before invoking this function.
 * No catalog average costs or aggregate variant quantities enter the result. */
import { retailSackRangeCost } from "./retailSackCostAllocation.mjs";
const SCALE = 1000000n;
const micros = (s) => {
  if (typeof s !== "string" || !/^\d+\.\d{6}$/.test(s)) throw Error("Invalid exact sack value");
  return BigInt(s.replace(".", ""));
};
const money = (n) => `${n / SCALE}.${(n % SCALE).toString().padStart(6, "0")}`;
const normalize = (s) =>
  String(s ?? "")
    .normalize("NFKC")
    .trim()
    .toLowerCase();
const safeAdd = (a, b) => {
  const sum = a + b;
  if (!Number.isSafeInteger(sum)) throw Error("Sack inventory quantity exceeds safe precision");
  return sum;
};
const attributes = ["category", "brand", "size", "color"];
const searchFields = ["name", "sku", "barcode", "sackReference", "sackCode", ...attributes];
const isOnHand = (status) => status === "receiving" || status === "available";
function matchesStatus(status, filter) {
  if (!filter || filter === "all") return true;
  return filter === "remaining" ? isOnHand(status) : status === filter;
}
function matches(row, f) {
  if (!["sackId", "supplierId", "locationId"].every((key) => !f[key] || row[key] === f[key])) return false;
  if (f.sackReference && ![row.sackReference, row.sackCode].some((v) => normalize(v) === normalize(f.sackReference)))
    return false;
  if (!matchesStatus(row.status, f.status)) return false;
  if (!attributes.every((field) => !f[field] || normalize(row[field]) === normalize(f[field]))) return false;
  return !f.search || searchFields.some((field) => normalize(row[field]).includes(normalize(f.search)));
}
function inventoryRow(sack, range, line, item) {
  if (!line || !item || line.quantity !== item.quantity || range.sackId !== sack.sackId)
    throw Error("Missing original sack item");
  return {
    sackId: sack.sackId,
    sackReference: sack.sackReference,
    sackCode: sack.sackCode,
    supplierId: sack.supplierId,
    receivedDate: sack.receivedDate,
    version: sack.version,
    originalLocationId: sack.locationId,
    rowNumber: range.rowNumber,
    variantId: range.variantId,
    barcode: range.barcode,
    locationId: range.locationId,
    status: range.status,
    name: item.name,
    category: item.category,
    brand: item.brand,
    size: item.size,
    color: item.color,
    sku: item.sku,
    originalQuantity: line.quantity,
  };
}

function addRange(grouped, row, quantity, value) {
  const key = [row.sackId, row.rowNumber, row.variantId, row.locationId, row.status].join(":");
  const old = grouped.get(key);
  if (old) {
    old.quantity = safeAdd(old.quantity, quantity);
    old.value += value;
  } else grouped.set(key, { ...row, key, quantity: quantity, value });
}

const statusFields = new Map([
  ["receiving", "receiving"],
  ["available", "available"],
  ["sold", "sold"],
  ["in_transit", "inTransit"],
  ["discarded", "discarded"],
]);
function addTotals(totals, status, quantity, value) {
  const field = statusFields.get(status);
  if (!field) throw Error("Unknown sack range state");
  totals[field].quantity = safeAdd(totals[field].quantity, quantity);
  totals[field].value += value;
}
function addSack(sack, filters, grouped, facet, totals) {
  const facetFilters = { ...filters, category: undefined, brand: undefined, size: undefined, color: undefined };
  const lines = new Map(sack.allocation.lines.map((l) => [l.rowNumber, l]));
  const items = new Map(sack.contents.map((l) => [l.rowNumber, l]));
  if (lines.size !== sack.allocation.lines.length || items.size !== sack.contents.length || items.size !== lines.size)
    throw Error("Sack line identity mismatch");
  for (const range of sack.batches) {
    const line = lines.get(range.rowNumber),
      item = items.get(range.rowNumber);
    const row = inventoryRow(sack, range, line, item);
    const value = micros(retailSackRangeCost(line, range.offset, range.quantity));
    if (matches(row, facetFilters)) {
      for (const field of Object.keys(facet)) if (row[field]) facet[field].add(row[field]);
    }
    if (!matches(row, filters)) continue;
    addRange(grouped, row, range.quantity, value);
    addTotals(totals, row.status, range.quantity, value);
  }
}

function summarize(totals) {
  const entries = Object.entries(totals).flatMap(([key, { quantity, value }]) => [
    [key + "Quantity", quantity],
    [key + "Value", money(value)],
  ]);
  return {
    ...Object.fromEntries(entries),
    remainingQuantity: safeAdd(totals.receiving.quantity, totals.available.quantity),
    remainingValue: money(totals.receiving.value + totals.available.value),
  };
}
function inventoryRows(grouped) {
  return [...grouped.values()]
    .sort(
      (a, b) =>
        b.sackId - a.sackId ||
        a.rowNumber - b.rowNumber ||
        a.locationId - b.locationId ||
        a.status.localeCompare(b.status)
    )
    .map(({ value, ...row }) => ({
      ...row,
      remainingQuantity: isOnHand(row.status) ? row.quantity : 0,
      value: money(value),
      remainingValue: money(isOnHand(row.status) ? value : 0n),
      averageCost: money((value + BigInt(row.quantity) / 2n) / BigInt(row.quantity)),
    }));
}

export function projectSackLocationInventory(sacks, filters = {}) {
  const grouped = new Map();
  const facet = { category: new Set(), brand: new Set(), size: new Set(), color: new Set() };
  const totals = Object.fromEntries([...statusFields.values()].map((field) => [field, { quantity: 0, value: 0n }]));
  const seenSacks = new Set();
  for (const sack of sacks) {
    if (seenSacks.has(sack.sackId)) throw Error("Duplicate sack in location inventory");
    seenSacks.add(sack.sackId);
    addSack(sack, filters, grouped, facet, totals);
  }
  const rows = inventoryRows(grouped);
  const offset = filters.offset ?? 0,
    limit = filters.limit ?? 50;
  return {
    rows: rows.slice(offset, offset + limit),
    total: rows.length,
    nextOffset: offset + limit < rows.length ? offset + limit : null,
    summary: summarize(totals),
    facets: Object.fromEntries(Object.entries(facet).map(([k, v]) => [k, [...v].sort((a, b) => a.localeCompare(b))])),
  };
}
