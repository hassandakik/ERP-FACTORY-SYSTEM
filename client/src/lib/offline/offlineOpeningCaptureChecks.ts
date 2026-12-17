import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";

type OpeningStockQuantity = { quantity: number };
type OpeningStockItem = {
  id: number;
  code: string;
  name: string;
  uom: string;
  opening: OpeningStockQuantity;
  closing: OpeningStockQuantity;
};
type OpeningStockGroup = {
  id: number;
  code: string;
  name: string;
  itemCount: number;
  opening: OpeningStockQuantity;
  closing: OpeningStockQuantity;
  items: OpeningStockItem[];
};
type GrandTotal = { opening?: OpeningStockQuantity; closing?: OpeningStockQuantity };
type CheckedHeader = Record<string, unknown> & { capturedAt: string; revision: string };

function quantity(candidate: unknown): candidate is OpeningStockQuantity {
  const row = candidate as Record<string, unknown> | null;
  return !!row && typeof row.quantity === "number" && Number.isFinite(row.quantity);
}

function item(candidate: unknown) {
  const row = candidate as OpeningStockItem;
  return (
    !!row &&
    Number.isSafeInteger(row.id) &&
    row.id > 0 &&
    typeof row.code === "string" &&
    typeof row.name === "string" &&
    typeof row.uom === "string" &&
    quantity(row.opening) &&
    quantity(row.closing)
  );
}

const quantityValue = (candidate: unknown) => Number((candidate as OpeningStockQuantity | null)?.quantity);

function sameQuantity(left: number, right: number) {
  return (
    Number.isFinite(left) &&
    Number.isFinite(right) &&
    Math.abs(left - right) <= 1e-9 * Math.max(1, Math.abs(left), Math.abs(right))
  );
}

function validHeader(record: Record<string, unknown>, actor: OfflineReadActor): record is CheckedHeader {
  return (
    !!record &&
    record.basisVersion === "opening-stock-atomic-v1" &&
    record.companyId === actor.companyId &&
    record.complete === true &&
    typeof record.capturedAt === "string" &&
    Number.isFinite(Date.parse(record.capturedAt)) &&
    typeof record.revision === "string" &&
    !!record.revision
  );
}

function validLocations(locationIds: number[] | undefined, selectedLocationIds: number[]): locationIds is number[] {
  if (!Array.isArray(locationIds) || !locationIds.length || locationIds.length > 100) return false;
  if (locationIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) return false;
  if (new Set(locationIds).size !== locationIds.length) return false;
  return !(selectedLocationIds.length > 0 && JSON.stringify(locationIds) !== JSON.stringify(selectedLocationIds));
}

function validGroupFields(group: OpeningStockGroup) {
  return (
    !!group &&
    Number.isSafeInteger(group.id) &&
    group.id > 0 &&
    typeof group.code === "string" &&
    typeof group.name === "string" &&
    Number.isSafeInteger(group.itemCount) &&
    group.itemCount === group.items?.length &&
    quantity(group.opening) &&
    quantity(group.closing)
  );
}

function validGroup(group: OpeningStockGroup) {
  if (!validGroupFields(group) || !Array.isArray(group.items) || !group.items.every(item)) return false;
  const opening = group.items.reduce((sum, row) => sum + quantityValue(row.opening), 0);
  const closing = group.items.reduce((sum, row) => sum + quantityValue(row.closing), 0);
  return sameQuantity(quantityValue(group.opening), opening) && sameQuantity(quantityValue(group.closing), closing);
}

function validGroups(
  record: Record<string, unknown>,
  groups: OpeningStockGroup[] | undefined,
  totalItems: number,
  itemIds: number[]
): groups is OpeningStockGroup[] {
  if (!Array.isArray(groups) || groups.length > 250 || record.totalGroups !== groups.length) return false;
  if (record.totalItems !== totalItems || totalItems > 5_000 || groups.some((group) => !validGroup(group)))
    return false;
  return new Set(groups.map((group) => group.id)).size === groups.length && new Set(itemIds).size === itemIds.length;
}

function validGrandTotal(
  grandTotal: GrandTotal | undefined,
  groups: OpeningStockGroup[]
): grandTotal is { opening: OpeningStockQuantity; closing: OpeningStockQuantity } {
  if (!grandTotal || !quantity(grandTotal.opening) || !quantity(grandTotal.closing)) return false;
  const opening = groups.reduce((sum, group) => sum + quantityValue(group.opening), 0);
  const closing = groups.reduce((sum, group) => sum + quantityValue(group.closing), 0);
  return sameQuantity(grandTotal.opening.quantity, opening) && sameQuantity(grandTotal.closing.quantity, closing);
}

export function openingStockCapture(value: unknown, actor: OfflineReadActor, selectedLocationIds: number[]) {
  const record = value as Record<string, unknown>;
  const groups = record?.groups as OpeningStockGroup[] | undefined;
  const locationIds = record?.locationIds as number[] | undefined;
  const totalItems = Array.isArray(groups)
    ? groups.reduce((sum, group) => sum + (Array.isArray(group.items) ? group.items.length : 0), 0)
    : -1;
  const itemIds = Array.isArray(groups)
    ? groups.flatMap((group) => (Array.isArray(group.items) ? group.items.map((row) => row.id) : []))
    : [];
  const grandTotal = record?.grandTotal as GrandTotal | undefined;
  if (
    !validHeader(record, actor) ||
    !validLocations(locationIds, selectedLocationIds) ||
    !validGroups(record, groups, totalItems, itemIds) ||
    !validGrandTotal(grandTotal, groups)
  )
    throw new Error("OFFLINE_OPENING_STOCK_CAPTURE_INVALID");
  // Every field below was just checked; extra fields of the response are kept as they were.
  const checked = {
    basisVersion: "opening-stock-atomic-v1",
    companyId: actor.companyId,
    locationIds,
    capturedAt: record.capturedAt,
    revision: record.revision,
    complete: true as const,
    totalGroups: groups.length,
    totalItems,
    grandTotal: { opening: grandTotal.opening, closing: grandTotal.closing },
    groups,
  };
  return { ...record, ...checked };
}
