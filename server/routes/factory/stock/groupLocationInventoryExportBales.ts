// Extracted from ./buildLocationInventoryExportWorkbook.ts: groups export bales by location and product.
import type Decimal from "decimal.js";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import type { loadLocationInventoryExportBales } from "./loadLocationInventoryExportBales";

export type GroupedLocRow = {
  locationName: string;
  articleCode: string;
  productName: string;
  category: string;
  baleCount: number;
  lostCount: number;
  totalWeight: Decimal;
  productionPrice: Decimal;
};

type ExportBale = Extract<
  Awaited<ReturnType<typeof loadLocationInventoryExportBales>>,
  { bales: unknown }
>["bales"][number];

function addBaleToGroup(
  target: Map<string, GroupedLocRow>,
  b: ExportBale,
  {
    catName,
    locationMap,
    productProductionPriceMap,
  }: { catName: string; locationMap: Map<number, string>; productProductionPriceMap: Map<number, Decimal> }
) {
  const locId = b.erpLocationId ?? 0;
  const pid = b.productId ?? 0;
  const key = `${locId}::${pid}`;
  const weight = toMoney(b.weightKg);
  const existing = target.get(key);
  if (existing) {
    existing.totalWeight = existing.totalWeight.plus(weight);
    existing.baleCount += 1;
    existing.lostCount += b.status === "LOST" ? 1 : 0;
  } else {
    target.set(key, {
      locationName: locationMap.get(locId) || `Location #${locId}`,
      articleCode: b.articleCode || "",
      productName: b.productName || "Unknown",
      category: catName,
      totalWeight: weight,
      baleCount: 1,
      lostCount: b.status === "LOST" ? 1 : 0,
      productionPrice: productProductionPriceMap.get(pid) ?? new MoneyDecimal(0),
    });
  }
}

export function groupLocationInventoryBales({
  bales,
  locationMap,
  productCategoryNameMap,
  productProductionPriceMap,
  isWiperOrGarbage,
}: {
  bales: ExportBale[];
  locationMap: Map<number, string>;
  productCategoryNameMap: Map<number, string>;
  productProductionPriceMap: Map<number, Decimal>;
  isWiperOrGarbage: (catName: string) => boolean;
}) {
  const mainGrouped = new Map<string, GroupedLocRow>();
  const wgGrouped = new Map<string, GroupedLocRow>();

  for (const b of bales) {
    const pid = b.productId ?? 0;
    const catName = productCategoryNameMap.get(pid) || b.category || "";
    const target = isWiperOrGarbage(catName) ? wgGrouped : mainGrouped;
    addBaleToGroup(target, b, { catName, locationMap, productProductionPriceMap });
  }
  return { mainGrouped, wgGrouped };
}
