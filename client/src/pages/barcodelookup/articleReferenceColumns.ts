import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { LookupDate, LookupLabelPrint } from "./types";
import { barcodelookupText } from "@/i18n/catalog/barcodelookup";

/** The calendar day the table shows (it prints the local date). */
function localDay(value: LookupDate): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/*
 * An article lookup returns every bale reference printed for the article (the
 * server caps only the "matching products" picker, not the references). Rules
 * narrow the references on screen; the References count in the header keeps
 * every reference. Clicking a row still opens that reference.
 */
export const articleReferenceColumns = defineLoadedTableColumns(
  ["reference", "weight", "printed", "status", "scanned"] as const,
  {
    get reference() {
      return barcodelookupText("barcodelookup.referenceNo");
    },
    get weight() {
      return barcodelookupText("barcodelookup.approxWeightKg");
    },
    get printed() {
      return barcodelookupText("barcodelookup.printedAt");
    },
    get status() {
      return barcodelookupText("barcodelookup.status");
    },
    get scanned() {
      return barcodelookupText("barcodelookup.scanned");
    },
  },
  { reference: "text", weight: "number", printed: "date", status: "text", scanned: "text" },
  {
    reference: (row: LookupLabelPrint) => row.referenceNumber?.trim() || null,
    weight: (row: LookupLabelPrint) => {
      const kg = parseFloat(row.approxWeightKg);
      return Number.isFinite(kg) ? String(kg) : null;
    },
    printed: (row: LookupLabelPrint) => localDay(row.printedAt),
    status: (row: LookupLabelPrint) => row.baleStatus?.trim() || null,
    scanned: (row: LookupLabelPrint) =>
      row.scannedAt ? barcodelookupText("barcodelookup.scanned") : barcodelookupText("barcodelookup.notScanned"),
  }
);
