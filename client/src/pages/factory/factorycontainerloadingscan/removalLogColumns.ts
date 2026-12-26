import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { BaleRemoval } from "./types";
import { factoryLoadingText } from "@/i18n/catalog/factory-loading";

/** Calendar day of the removal in the viewer's time zone, matching the displayed time. */
function localDay(value: string): string | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Read-only removed-bales log of one loading. The log is the complete,
 * order-scoped audit list (no server cap). "Removed by" names an operator
 * and is deliberately not offered as a filter.
 */
export const removalLogColumns = defineLoadedTableColumns(
  ["reference", "article", "weight", "removedAt"] as const,
  labelSet(
    {
      reference: "factory-loading.reference",
      article: "factory-loading.article",
      weight: "factory-loading.weight",
      removedAt: "factory-loading.removedOn",
    },
    factoryLoadingText
  ),
  { reference: "text", article: "text", weight: "number", removedAt: "date" },
  {
    reference: (r: BaleRemoval) => r.referenceNumber || null,
    article: (r: BaleRemoval) => r.articleCode || null,
    weight: (r: BaleRemoval) => (r.weightKg && Number.isFinite(Number(r.weightKg)) ? String(Number(r.weightKg)) : null),
    removedAt: (r: BaleRemoval) => localDay(r.removedAt),
  }
);
