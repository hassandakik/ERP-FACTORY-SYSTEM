import { and, eq, inArray, isNull } from "drizzle-orm";
import { companies, locations, stockItems } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { sumMoney } from "../../../lib/money";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { factoryBaleMirrorStockItemIds } from "../../accounting/perpetualInventory/factoryValuation";
import { readLegacyLinkedReceiptMovementsAfter } from "../../inventory/readLegacyLinkedReceiptMovementsAfter";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { openingCutoff } from "./openingBalanceMath";
import type { OpeningBalanceScope } from "./readOpeningBalance";
import { periodMovementSql, type PeriodMovementRow } from "./inwardsMovementSql";
import { summarizeInwards, type ScopedMovement } from "./inwardsMath";

export type InwardsScope = OpeningBalanceScope & { endDate: string };

async function readableCompany(tx: DbTransaction, companyId: number, input: InwardsScope) {
  openingCutoff(input.endDate);
  if (input.endDate < input.startDate || input.endDate > (await companyBusinessDate(companyId, tx))) {
    throw new Error("STOCK_INWARDS_PERIOD_INVALID");
  }
  const [company] = await tx
    .select({ type: companies.companyType, currency: companies.baseCurrency })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  if (!company) throw new Error("STOCK_INWARDS_COMPANY_NOT_FOUND");
  return company;
}

async function readableLocations(tx: DbTransaction, companyId: number, authorizedIds: readonly number[]) {
  const ids = [...new Set(authorizedIds)];
  const allowed = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.companyId, companyId), isNull(locations.deletedAt)));
  const known = new Set(allowed.map((location) => location.id));
  if (!ids.length || ids.some((id) => !known.has(id))) throw new Error("STOCK_INWARDS_LOCATION_SCOPE_INVALID");
  return { ids, fullScope: allowed.length === ids.length };
}

async function readMovements(
  tx: DbTransaction,
  companyId: number,
  locationIds: number[],
  { startDate, endDate }: InwardsScope
): Promise<PeriodMovementRow[]> {
  const result = await tx.execute<PeriodMovementRow>(periodMovementSql({ companyId, locationIds, startDate, endDate }));
  const cutoff = openingCutoff(startDate);
  const legacy = await readLegacyLinkedReceiptMovementsAfter(tx, companyId, locationIds, cutoff, endDate);
  return [
    ...result.rows,
    ...legacy.map((r) => ({
      source: "legacy-linked-receipt",
      lineId: r.lineId,
      day: r.day,
      locationId: r.locationId,
      stockItemId: r.stockItemId,
      quantity: r.quantityDelta,
      value: r.valueDelta,
      declaredValue: null,
      basis: "posted",
    })),
  ];
}

async function readItems(tx: DbTransaction, companyId: number, movements: readonly PeriodMovementRow[]) {
  const itemIds = [...new Set(movements.flatMap((row) => row.stockItemId ?? []))];
  if (!itemIds.length) return new Map<number, MovedItem>();
  const items = await tx
    .select({ stockItemId: stockItems.id, stockGroupId: stockItems.stockGroupId, uom: stockItems.uom })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), inArray(stockItems.id, itemIds)));
  return new Map<number, MovedItem>(items.map((item) => [item.stockItemId, item]));
}

type MovedItem = { stockItemId: number; stockGroupId: number | null; uom: string | null };

/** Both filters are optional; an item without a group is in none of the chosen groups. */
function itemFilter({ stockGroupIds = [], stockItemIds = [] }: InwardsScope) {
  const groups = new Set<number | null>(stockGroupIds);
  const items = new Set(stockItemIds);
  return {
    unfiltered: !groups.size && !items.size,
    wantsItem: (stockItemId: number) => !items.size || items.has(stockItemId),
    wantsGroup: (stockGroupId: number | null) => !groups.size || groups.has(stockGroupId),
  };
}

interface Allocation {
  fullScope: boolean;
  items: ReadonlyMap<number, MovedItem>;
  mirrors: ReadonlySet<number>;
  filter: ReturnType<typeof itemFilter>;
}

/** The item a movement belongs to, or why it has none in this report. */
function movedItem(row: PeriodMovementRow, { fullScope, items, filter }: Allocation) {
  // Without a location it belongs to the company as a whole.
  if (row.locationId === null) return fullScope ? "unallocated" : "not-asked";
  if (row.stockItemId === null) return "unallocated";
  if (!filter.wantsItem(row.stockItemId)) return "not-asked";
  const item = items.get(row.stockItemId);
  if (!item) return "unallocated";
  return filter.wantsGroup(item.stockGroupId) ? item : "not-asked";
}

/** Gives every movement its item; those without one are counted apart, never dropped. */
function allocateMovements(movements: readonly PeriodMovementRow[], allocation: Allocation) {
  const unallocated: PeriodMovementRow[] = [];
  const scoped: ScopedMovement[] = [];
  let mirrorLines = 0;
  for (const row of movements) {
    const item = movedItem(row, allocation);
    if (item === "not-asked") continue;
    if (item === "unallocated") unallocated.push(row);
    else if (allocation.mirrors.has(item.stockItemId)) mirrorLines++;
    else scoped.push({ ...row, ...item, uom: item.uom ?? "" });
  }
  return { scoped, unallocated, mirrorLines };
}

function movementExclusions(unallocated: readonly PeriodMovementRow[], mirrorLines: number, canAllocate: boolean) {
  const unitemized = unallocated.filter((row) => row.stockItemId === null && row.source.startsWith("evidence:"));
  const value = (rows: readonly PeriodMovementRow[]) =>
    canAllocate ? sumMoney(rows.map((row) => row.value)).toFixed() : null;
  return {
    mirrorLines,
    unallocatedLines: unallocated.length,
    unallocatedValue: value(unallocated),
    unitemizedPeriodValue: value(unitemized),
    otherUnallocatedLines: unallocated.length - unitemized.length,
  };
}

/** Server-authorized company and locations only; no posting or live writes. */
export async function readInwardsTx(tx: DbTransaction, input: InwardsScope) {
  const companyId = await assertTransactionCompanyScope(tx, input.companyId);
  const company = await readableCompany(tx, companyId, input);
  if (["factory", "factory_v2", "retail"].includes(company.type ?? "")) {
    return { status: "unsupported" as const, companyId, reason: "STOCK_INWARDS_SPECIALIZED_COST_SOURCE_REQUIRED" };
  }
  const { ids, fullScope } = await readableLocations(tx, companyId, input.authorizedLocationIds);
  const raw = await readMovements(tx, companyId, ids, input);
  const filter = itemFilter(input);
  const { scoped, unallocated, mirrorLines } = allocateMovements(raw, {
    fullScope,
    items: await readItems(tx, companyId, raw),
    mirrors: await factoryBaleMirrorStockItemIds(tx, companyId),
    filter,
  });
  const summary = summarizeInwards(scoped);
  const canAllocate = filter.unfiltered && (fullScope || !raw.some((row) => row.locationId === null));
  return {
    status: "calculated_unverified" as const,
    companyId,
    currency: company.currency ?? "USD",
    companyType: company.type,
    startDate: input.startDate,
    endDate: input.endDate,
    locationIds: ids,
    ...summary,
    rawMovements: scoped,
    exclusions: movementExclusions(unallocated, mirrorLines, canAllocate),
    evidenceWarnings: [
      ...summary.evidenceWarnings,
      "PERIOD_RECONCILIATION_NOT_CERTIFIED",
      "OTW_NOT_OWNED_INWARDS",
      ...(unallocated.length || !canAllocate ? ["UNALLOCATED_MOVEMENTS"] : []),
    ],
  };
}

export function readInwards(input: InwardsScope) {
  return db.transaction((tx) => readInwardsTx(tx, input), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}
