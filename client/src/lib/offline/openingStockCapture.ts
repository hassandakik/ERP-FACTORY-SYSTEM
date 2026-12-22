import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";

import { offlineError } from "./offlineError";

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

export function openingStockCapture(value: unknown, actor: OfflineReadActor, selectedLocationIds: number[]) {
  const record = value as Record<string, unknown>;
  const groups = record?.groups as OpeningStockGroup[] | undefined;
  const locationIds = record?.locationIds as number[] | undefined;
  const { totalItems, itemIds, groupOpeningTotal, groupClosingTotal } = openingItems(groups);
  const grandTotal = record?.grandTotal as
    { opening?: OpeningStockQuantity; closing?: OpeningStockQuantity } | undefined;
  if (
    !validOpeningCaptureIdentity(record, actor) ||
    !validOpeningLocationScope(locationIds, selectedLocationIds) ||
    !Array.isArray(groups) ||
    invalidOpeningTotals(record, groups, totalItems, itemIds) ||
    !grandTotal ||
    !quantity(grandTotal.opening) ||
    !quantity(grandTotal.closing) ||
    !sameQuantity(quantityValue(grandTotal.opening), groupOpeningTotal) ||
    !sameQuantity(quantityValue(grandTotal.closing), groupClosingTotal)
  )
    throw offlineError("OFFLINE_OPENING_STOCK_CAPTURE_INVALID");
  return {
    basisVersion: record.basisVersion,
    companyId: actor.companyId,
    locationIds,
    capturedAt: record.capturedAt,
    revision: record.revision,
    groups,
    grandTotal,
  };
}

const quantity = (candidate: unknown): candidate is OpeningStockQuantity => {
  const row = candidate as Record<string, unknown> | null;
  return !!row && typeof row.quantity === "number" && Number.isFinite(row.quantity);
};
const item = (candidate: unknown) => {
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
};
const quantityValue = (candidate: unknown) => Number((candidate as OpeningStockQuantity | null)?.quantity);
const sameQuantity = (left: number, right: number) =>
  Number.isFinite(left) &&
  Number.isFinite(right) &&
  Math.abs(left - right) <= 1e-9 * Math.max(1, Math.abs(left), Math.abs(right));

function invalidOpeningGroup(group: OpeningStockGroup) {
  return (
    invalidGroupIdentity(group) ||
    !Number.isSafeInteger(group.itemCount) ||
    group.itemCount !== group.items?.length ||
    !quantity(group.opening) ||
    !quantity(group.closing) ||
    !Array.isArray(group.items) ||
    !group.items.every(item) ||
    !sameQuantity(
      quantityValue(group.opening),
      group.items.reduce((sum, row) => sum + quantityValue(row.opening), 0)
    ) ||
    !sameQuantity(
      quantityValue(group.closing),
      group.items.reduce((sum, row) => sum + quantityValue(row.closing), 0)
    )
  );
}

function validOpeningCaptureIdentity(
  record: Record<string, unknown>,
  actor: OfflineReadActor
): record is Record<string, unknown> & {
  basisVersion: "opening-stock-atomic-v1";
  capturedAt: string;
  revision: string;
} {
  return !(
    !record ||
    record.basisVersion !== "opening-stock-atomic-v1" ||
    record.companyId !== actor.companyId ||
    record.complete !== true ||
    typeof record.capturedAt !== "string" ||
    !Number.isFinite(Date.parse(record.capturedAt)) ||
    typeof record.revision !== "string" ||
    !record.revision
  );
}

function validOpeningLocationScope(
  locationIds: number[] | undefined,
  selectedLocationIds: number[]
): locationIds is number[] {
  return !(
    !Array.isArray(locationIds) ||
    !locationIds.length ||
    locationIds.length > 100 ||
    locationIds.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
    new Set(locationIds).size !== locationIds.length ||
    (selectedLocationIds.length > 0 && JSON.stringify(locationIds) !== JSON.stringify(selectedLocationIds))
  );
}

function openingItems(groups: OpeningStockGroup[] | undefined) {
  const totalItems = Array.isArray(groups)
    ? groups.reduce((sum, group) => sum + (Array.isArray(group.items) ? group.items.length : 0), 0)
    : -1;
  const itemIds = Array.isArray(groups)
    ? groups.flatMap((group) => (Array.isArray(group.items) ? group.items.map((row) => row.id) : []))
    : [];
  const groupOpeningTotal = Array.isArray(groups)
    ? groups.reduce((sum, group) => sum + quantityValue(group.opening), 0)
    : NaN;
  const groupClosingTotal = Array.isArray(groups)
    ? groups.reduce((sum, group) => sum + quantityValue(group.closing), 0)
    : NaN;
  return { totalItems, itemIds, groupOpeningTotal, groupClosingTotal };
}

function invalidOpeningTotals(
  record: Record<string, unknown>,
  groups: OpeningStockGroup[],
  totalItems: number,
  itemIds: number[]
) {
  return (
    groups.length > 250 ||
    record.totalGroups !== groups.length ||
    record.totalItems !== totalItems ||
    totalItems > 5000 ||
    groups.some(invalidOpeningGroup) ||
    new Set(groups.map((group) => group.id)).size !== groups.length ||
    new Set(itemIds).size !== itemIds.length
  );
}

function invalidGroupIdentity(group: OpeningStockGroup) {
  return (
    !group ||
    !Number.isSafeInteger(group.id) ||
    group.id <= 0 ||
    typeof group.code !== "string" ||
    typeof group.name !== "string"
  );
}
