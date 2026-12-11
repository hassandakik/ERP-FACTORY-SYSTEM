import type { OfflineReadActor } from "./offlineReadCacheFindColdStartTicket";
import type { OfflineReadRecipe } from "./offlineBackgroundCatalog";

const BASIS = "offline-preparation-selections-v1" as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface DaybookPreparationSelection {
  enabled: boolean;
  startDate: string;
  endDate: string;
  sort: "asc" | "desc";
  hideHistoricalOtw: boolean;
  pageSize: 100 | 250;
}

export interface OfflinePreparationSelections {
  basis: typeof BASIS;
  companyId: number;
  userId: string;
  daybook: DaybookPreparationSelection;
  inventory: { enabled: boolean; locationId: number | null; pageSize: 100 | 250 };
  stockItems: { enabled: boolean; search: string; active: "all" | "true" | "false"; pageSize: 100 | 250 };
}

function key(actor: OfflineReadActor): string {
  return "erp:offline-preparation-selections:" + JSON.stringify([actor.companyId, actor.userId]);
}

function validDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validatePreparationSelections(
  actor: OfflineReadActor,
  value: unknown
): OfflinePreparationSelections | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Partial<OfflinePreparationSelections>;
  const scope = input.daybook;
  const inventory = input.inventory;
  const stockItems = input.stockItems ?? { enabled: false, search: "", active: "all", pageSize: 100 };
  if (
    input.basis !== BASIS ||
    input.companyId !== actor.companyId ||
    input.userId !== actor.userId ||
    !scope ||
    typeof scope.enabled !== "boolean" ||
    !validDate(scope.startDate) ||
    !validDate(scope.endDate) ||
    scope.startDate > scope.endDate ||
    !["asc", "desc"].includes(scope.sort) ||
    typeof scope.hideHistoricalOtw !== "boolean" ||
    ![100, 250].includes(scope.pageSize) ||
    !inventory ||
    typeof inventory.enabled !== "boolean" ||
    (inventory.locationId !== null && (!Number.isSafeInteger(inventory.locationId) || inventory.locationId <= 0)) ||
    ![100, 250].includes(inventory.pageSize) ||
    typeof stockItems.enabled !== "boolean" ||
    typeof stockItems.search !== "string" ||
    stockItems.search.length > 100 ||
    stockItems.search.includes("\0") ||
    !["all", "true", "false"].includes(stockItems.active) ||
    ![100, 250].includes(stockItems.pageSize)
  )
    return null;
  const days = (Date.parse(scope.endDate) - Date.parse(scope.startDate)) / 86_400_000;
  return days <= 366
    ? { basis: BASIS, companyId: actor.companyId, userId: actor.userId, daybook: scope, inventory, stockItems }
    : null;
}

export function loadOfflinePreparationSelections(actor: OfflineReadActor): OfflinePreparationSelections | null {
  try {
    return validatePreparationSelections(actor, JSON.parse(localStorage.getItem(key(actor)) ?? "null"));
  } catch {
    return null;
  }
}

export function saveOfflinePreparationSelections(
  actor: OfflineReadActor,
  daybook: DaybookPreparationSelection,
  inventory = { enabled: false, locationId: null as number | null, pageSize: 100 as const },
  stockItems = { enabled: false, search: "", active: "all" as const, pageSize: 100 as const }
): OfflinePreparationSelections {
  const value = validatePreparationSelections(actor, { basis: BASIS, ...actor, daybook, inventory, stockItems });
  if (!value) throw new Error("OFFLINE_PREPARATION_SELECTION_INVALID");
  localStorage.setItem(key(actor), JSON.stringify(value));
  return value;
}

/** Planning only. The downloader must not execute this recipe until it can
 * acquire every page under one authoritative dataset revision. */
export function plannedOfflinePreparationRecipes(actor: OfflineReadActor): OfflineReadRecipe[] {
  const selection = loadOfflinePreparationSelections(actor)?.daybook;
  if (!selection?.enabled) return [];
  const query = new URLSearchParams({
    profile: "page",
    page: "1",
    pageSize: String(selection.pageSize),
    startDate: selection.startDate,
    endDate: selection.endDate,
    sort: selection.sort,
    sortOrder: selection.sort,
  });
  if (selection.hideHistoricalOtw) query.set("hideHistoricalOtw", "1");
  query.sort();
  return [{ page: "/daybook", url: `/api/daybook?${query}`, headers: [] }];
}

export function preparationVariantKey(actor: OfflineReadActor, recipe: OfflineReadRecipe): string {
  const headers = [...recipe.headers].sort(([a, av], [b, bv]) => a.localeCompare(b) || av.localeCompare(bv));
  return JSON.stringify([actor.companyId, actor.userId, recipe.page, recipe.url, headers]);
}
