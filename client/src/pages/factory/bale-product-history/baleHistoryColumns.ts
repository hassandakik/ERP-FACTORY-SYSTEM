import { labelSet } from "@/i18n/labelSet";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { getBaleHistoryStatusLabel } from "./BaleHistoryStatusBadge";
import type { BaleItem } from "./types";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

/** The calendar day of the Date/Time cell (it shows local time). */
function localDay(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/*
 * The month detail and all-months reads return every bale of the product and
 * location for the period with no row limit. Rules run after the search and
 * status toolbar. Cost/KG, Cost Price and Sell Price are role-gated money
 * columns and are never facets.
 */
export const baleHistoryColumns = defineLoadedTableColumns(
  ["code", "reference", "weight", "status", "date"] as const,
  labelSet(
    {
      code: "factory-production.baleCode2",
      reference: "factory-production.reference",
      weight: "factory-production.weightKg",
      status: "factory-production.status",
      date: "factory-production.dateTime",
    },
    factoryProductionText
  ),
  { code: "text", reference: "text", weight: "number", status: "text", date: "date" },
  {
    code: (bale: BaleItem) => bale.baleCode?.trim() || null,
    reference: (bale: BaleItem) => bale.referenceNumber?.trim() || null,
    weight: (bale: BaleItem) => {
      const kg = Number(bale.weightKg);
      return Number.isFinite(kg) ? String(kg) : null;
    },
    status: getBaleHistoryStatusLabel,
    date: (bale: BaleItem) => localDay(bale.createdAt),
  }
);
