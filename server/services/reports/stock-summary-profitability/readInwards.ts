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

/** Server-authorized company and locations only; no posting or live writes. */
export async function readInwardsTx(tx: DbTransaction, input: InwardsScope) {
  const cutoff = openingCutoff(input.startDate);
  openingCutoff(input.endDate);
  const companyId = await assertTransactionCompanyScope(tx, input.companyId);
  if (input.endDate < input.startDate || input.endDate > (await companyBusinessDate(companyId, tx))) {
    throw new Error("STOCK_INWARDS_PERIOD_INVALID");
  }
  const [company] = await tx
    .select({ type: companies.companyType, currency: companies.baseCurrency })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  if (!company) throw new Error("STOCK_INWARDS_COMPANY_NOT_FOUND");
  if (["factory", "factory_v2", "retail"].includes(company.type ?? "")) {
    return { status: "unsupported" as const, companyId, reason: "STOCK_INWARDS_SPECIALIZED_COST_SOURCE_REQUIRED" };
  }
  const ids = [...new Set(input.authorizedLocationIds)];
  if (!ids.length || ids.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
    throw new Error("STOCK_INWARDS_LOCATION_SCOPE_INVALID");
  }
  const allowed = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.companyId, companyId), isNull(locations.deletedAt)));
  if (ids.some((id) => !allowed.some((location) => location.id === id))) {
    throw new Error("STOCK_INWARDS_LOCATION_SCOPE_INVALID");
  }
  const fullScope = allowed.length === ids.length;
  const result = await tx.execute<PeriodMovementRow>(periodMovementSql(companyId, ids, input.startDate, input.endDate));
  const legacy = await readLegacyLinkedReceiptMovementsAfter(tx, companyId, ids, cutoff, input.endDate);
  const raw: PeriodMovementRow[] = [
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
  const itemIds = [...new Set(raw.flatMap((r) => (r.stockItemId === null ? [] : [r.stockItemId])))];
  const metadata = itemIds.length
    ? await tx
        .select({
          stockItemId: stockItems.id,
          stockGroupId: stockItems.stockGroupId,
          uom: stockItems.uom,
        })
        .from(stockItems)
        .where(and(eq(stockItems.companyId, companyId), inArray(stockItems.id, itemIds)))
    : [];
  const itemMap = new Map(metadata.map((item) => [item.stockItemId, item]));
  const mirrors = await factoryBaleMirrorStockItemIds(tx, companyId);
  const groups = new Set(input.stockGroupIds ?? []);
  const items = new Set(input.stockItemIds ?? []);
  const unallocated: PeriodMovementRow[] = [];
  const scoped: ScopedMovement[] = [];
  let mirrorLines = 0;
  for (const row of raw) {
    if (row.locationId === null || row.stockItemId === null) {
      if (fullScope || row.locationId !== null) unallocated.push(row);
      continue;
    }
    if (items.size && !items.has(row.stockItemId)) continue;
    const item = itemMap.get(row.stockItemId);
    if (!item) {
      unallocated.push(row);
      continue;
    }
    if (groups.size && (item.stockGroupId === null || !groups.has(item.stockGroupId))) continue;
    if (mirrors.has(item.stockItemId)) {
      mirrorLines++;
      continue;
    }
    scoped.push({ ...row, ...item, uom: item.uom ?? "" });
  }
  const summary = summarizeInwards(scoped);
  const canAllocate = !groups.size && !items.size && (fullScope || !raw.some((r) => r.locationId === null));
  const unitemized = unallocated.filter((row) => row.stockItemId === null && row.source.startsWith("evidence:"));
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
    exclusions: {
      mirrorLines,
      unallocatedLines: unallocated.length,
      unallocatedValue: canAllocate ? sumMoney(unallocated.map((r) => r.value)).toFixed() : null,
      unitemizedPeriodValue: canAllocate ? sumMoney(unitemized.map((r) => r.value)).toFixed() : null,
      otherUnallocatedLines: unallocated.length - unitemized.length,
    },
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
