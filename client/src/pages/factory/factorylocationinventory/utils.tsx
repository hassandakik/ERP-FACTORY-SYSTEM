/**
 * Pure helpers and lookup tables for the FactoryLocationInventory page.
 *
 * Extracted from FactoryLocationInventory.tsx during the Phase 4 god-file split.
 */

import { tonePillClass } from "@/lib/statusColors";
import type { FactoryBaleProduct, SortDir, SortField } from "./types";

export function applySortProducts(items: FactoryBaleProduct[], field: SortField, dir: SortDir) {
  return [...items].sort((a, b) => {
    let cmp = 0;
    switch (field) {
      case "name":
        cmp = a.productName.localeCompare(b.productName);
        break;
      case "bales":
        cmp = a.baleCount - b.baleCount;
        break;
      case "kg":
        cmp = a.totalWeight - b.totalWeight;
        break;
      case "value":
        cmp =
          (a.baleCount - (a.loadingCount ?? 0)) * parseFloat(a.sellingPrice || "0") -
          (b.baleCount - (b.loadingCount ?? 0)) * parseFloat(b.sellingPrice || "0");
        break;
    }
    return dir === "desc" ? -cmp : cmp;
  });
}

export const SPECIAL_FACTORY_CATS = ["Wipers", "Garbage"];

export function isSpecialFactoryCategory(name: string) {
  return SPECIAL_FACTORY_CATS.some((s) => s.toLowerCase() === name.trim().toLowerCase());
}

export const CATEGORY_COLORS: Record<string, string> = {
  Adult: tonePillClass("blue"),
  Uniform: tonePillClass("amber"),
  "AS MIX": tonePillClass("purple"),
  Kids: tonePillClass("emerald"),
  Ladies: tonePillClass("pink"),
  Winter: tonePillClass("cyan"),
  Wipers: tonePillClass("orange"),
  Garbage: tonePillClass("red"),
};

export function catColor(cat: string | null) {
  return CATEGORY_COLORS[cat ?? ""] ?? tonePillClass("neutral");
}
