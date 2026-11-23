// Extracted from ./generateStockPdf.ts
import type { generateStockPdfStep1 } from "./generateStockPdfStep1";

function fmtDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" }).replace(/ /g, "-");
}

export function generateStockPdfStep2(
  { rows }: Pick<ReturnType<typeof generateStockPdfStep1>, "rows">,
  locationName: string | undefined,
  companyName: string,
  stockGroupId: (number | null) | undefined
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
  const subTitle =
    stockGroupId !== undefined && groupNameForTitle ? `Godown Summary — ${groupNameForTitle}` : "Godown Summary";

  // ── Column geometry ──────────────────────────────────────────────────────────
  // Qty column split: number + UOM label
  const COL_UOM_W = 28; // UOM label (right-most)
  const COL_NUM_W = 58; // quantity number
  return { grandTotalQty, grandTotalValue, uomFirst, dateStr, printedStr, mainTitle, subTitle, COL_UOM_W, COL_NUM_W };
}
