import { and, eq, inArray, isNull } from "drizzle-orm";
import { companies, locations } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { sumMoney } from "../../../lib/money";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { factoryBaleMirrorStockItemIds } from "../../accounting/perpetualInventory/factoryValuation";
import {
  calculateHistoricalInventoryByLocation,
  unitemizedInventoryMovementsAfter,
} from "../../helpers/inventoryHistoryHelpers";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import {
  groupOpeningRows,
  openingCutoff,
  projectOpeningRow,
  summarizeOpeningRows,
  type OpeningRow,
} from "./openingBalanceMath";

export interface OpeningBalanceScope {
  companyId: number;
  startDate: string;
  /** Server-resolved allowed location IDs, never a raw request parameter. */
  authorizedLocationIds: readonly number[];
  stockGroupIds?: readonly number[];
  stockItemIds?: readonly number[];
}

export type OpeningBalanceResult =
  | {
      status: "unsupported";
      companyId: number;
      asOf: string;
      source: "factory" | "retail";
      reason: string;
    }
  | {
      status: "calculated_unverified";
      companyId: number;
      asOf: string;
      currency: string;
      source: "erp-location-inventory";
      locationIds: number[];
      rows: OpeningRow[];
      groups: ReturnType<typeof groupOpeningRows>;
      totals: ReturnType<typeof summarizeOpeningRows>;
      exclusions: {
        mirrorRows: number;
        mirrorCarryingValue: string;
        unitemizedHistoricalValue: string | null;
      };
      evidenceWarnings: string[];
    };

/**
 * Run inside the caller's repeatable-read, read-only transaction. This is an
 * internal calculation service, not a route or permission decision.
 * Same cutoff and scope can be reused for the preceding period's closing.
 */
export async function readOpeningBalanceTx(
  tx: DbTransaction,
  input: OpeningBalanceScope
): Promise<OpeningBalanceResult> {
  return readHistoricalBalanceTx(tx, input, openingCutoff(input.startDate));
}

/** Shared snapshot at an explicit inclusive business date. Unlike opening,
 * closing today never needs to pretend the report starts tomorrow. */
export async function readHistoricalBalanceTx(
  tx: DbTransaction,
  input: OpeningBalanceScope,
  asOf: string
): Promise<OpeningBalanceResult> {
  openingCutoff(input.startDate);
  openingCutoff(asOf);
  const companyId = await assertTransactionCompanyScope(tx, input.companyId);
  const [company] = await tx
    .select({
      type: companies.companyType,
      currency: companies.baseCurrency,
    })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  if (!company) throw new Error("STOCK_OPENING_COMPANY_NOT_FOUND");
  const businessDate = await companyBusinessDate(companyId, tx);
  if (input.startDate > businessDate || asOf > businessDate) throw new Error("STOCK_OPENING_FUTURE_START_DATE");
  // These workspaces have their own stock subledgers. Do not mistake ERP
  // bale mirrors or an empty ERP inventory for real factory/retail stock.
  if (company.type === "factory" || company.type === "factory_v2" || company.type === "retail") {
    return {
      status: "unsupported",
      companyId,
      asOf,
      source: company.type === "retail" ? "retail" : "factory",
      reason: "STOCK_OPENING_SPECIALIZED_HISTORICAL_COST_SOURCE_REQUIRED",
    };
  }
  const locationIds = await validatedLocations(tx, input);
  const historical = await calculateHistoricalInventoryByLocation(locationIds, companyId, asOf, tx);
  const mirrors = await factoryBaleMirrorStockItemIds(tx, companyId);
  const filters = {
    groups: new Set(input.stockGroupIds ?? []),
    items: new Set(input.stockItemIds ?? []),
  };
  const rows: OpeningRow[] = [];
  const excluded: OpeningRow[] = [];
  for (const locationId of locationIds) {
    for (const source of historical.get(locationId) ?? []) {
      if (filters.items.size && !filters.items.has(source.stockItemId)) continue;
      if (filters.groups.size && (source.stockGroupId === null || !filters.groups.has(source.stockGroupId))) continue;
      const row = projectOpeningRow(locationId, source);
      if (mirrors.has(row.stockItemId)) excluded.push(row);
      else rows.push(row);
    }
  }
  rows.sort((a, b) => a.locationId - b.locationId || a.stockItemId - b.stockItemId);
  const unitemizedHistoricalValue = await readUnitemizedValue(tx, input, asOf, locationIds);
  return {
    status: "calculated_unverified",
    companyId,
    asOf,
    currency: company.currency ?? "USD",
    source: "erp-location-inventory",
    locationIds,
    rows,
    groups: groupOpeningRows(rows),
    totals: summarizeOpeningRows(rows),
    exclusions: {
      mirrorRows: excluded.length,
      mirrorCarryingValue: sumMoney(excluded.map((row) => row.carryingValue)).toFixed(),
      unitemizedHistoricalValue,
    },
    evidenceWarnings: [
      "HISTORICAL_RECONCILIATION_NOT_CERTIFIED",
      "HISTORICAL_ITEM_GROUP_AND_UOM_CURRENT_METADATA",
      ...(unitemizedHistoricalValue === null ? ["UNITEMIZED_VALUE_NOT_ALLOCATABLE_TO_FILTER"] : []),
    ],
  };
}

async function validatedLocations(tx: DbTransaction, scope: OpeningBalanceScope): Promise<number[]> {
  const requested = [...new Set(scope.authorizedLocationIds)];
  if (!requested.length || requested.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
    throw new Error("STOCK_OPENING_LOCATION_SCOPE_INVALID");
  }
  const allowed = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(
      and(eq(locations.companyId, scope.companyId), isNull(locations.deletedAt), inArray(locations.id, requested))
    );
  if (allowed.length !== requested.length) throw new Error("STOCK_OPENING_LOCATION_SCOPE_INVALID");
  return allowed.map((row) => row.id).sort((a, b) => a - b);
}

async function readUnitemizedValue(tx: DbTransaction, input: OpeningBalanceScope, asOf: string, locationIds: number[]) {
  if (input.stockGroupIds?.length || input.stockItemIds?.length) return null;
  const unitemized = await unitemizedInventoryMovementsAfter(tx, input.companyId, asOf);
  const companyLocations = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.companyId, input.companyId), isNull(locations.deletedAt)));
  const completeScope = companyLocations.length === locationIds.length;
  if (!completeScope && unitemized.has(null)) return null;
  return sumMoney(
    [...unitemized]
      .filter(([id]) => (id === null ? completeScope : locationIds.includes(id)))
      .map(([, value]) => value.negated())
  ).toFixed();
}

/** Standalone entry point for callers outside an existing report transaction. */
export function readOpeningBalance(input: OpeningBalanceScope) {
  return db.transaction((tx) => readOpeningBalanceTx(tx, input), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}
