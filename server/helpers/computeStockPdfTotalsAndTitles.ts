// Extracted from ./generateStockPdf.ts
import type { loadStockPdfRows } from "./loadStockPdfRows";

function fmtDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" }).replace(/ /g, "-");
}

export function computeStockPdfTotalsAndTitles(
  { rows }: Pick<ReturnType<typeof loadStockPdfRows>, "rows">,
  locationName: string | undefined,
  companyName: string,
  stockGroupId: (number | null) | undefined,
  includeCost = true
) {
  const grandTotalQty = rows.reduce((s, r) => s + r.qty, 0);
  const grandTotalValue = rows.reduce((s, r) => s + r.totalValue, 0);
  const uomFirst = rows[0]?.uom || "BL";

  const now = new Date();
  const dateStr = fmtDate(now);
  const printedStr = `${dateStr} ${now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false })}`;

  // Title lines
  const mainTitle = locationName ?? companyName;
  const groupNameForTitle = stockGroupId === null ? "Unassigned" : rows[0]?.groupName;
  const groupTitle = stockGroupId === undefined ? "" : groupNameForTitle || "";
  const subTitle = includeCost ? ["Godown Summary", groupTitle].filter(Boolean).join(" — ") : groupTitle;

  // ── Column geometry ──────────────────────────────────────────────────────────
  // Qty column split: number + UOM label
  const COL_UOM_W = 28; // UOM label (right-most)
  const COL_NUM_W = 58; // quantity number
  return { grandTotalQty, grandTotalValue, uomFirst, dateStr, printedStr, mainTitle, subTitle, COL_UOM_W, COL_NUM_W };
}
