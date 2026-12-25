import type Decimal from "decimal.js";

/** The lines of a historical Kwacha PO with their native rates; undefined for a USD order. */
export function nativeKwachaLines(
  zwmHistorical: { lines: { nativeRate: string; nativeLineTotal: string }[] } | null,
  lines: { stockItemId: unknown; itemName?: string; rawName?: string }[],
  storedLines: { qty: Decimal; rate: Decimal; lineTotal: Decimal }[]
) {
  return zwmHistorical
    ? lines.map(
        (
          line: {
            stockItemId: unknown;
            itemName?: string;
            rawName?: string;
          },
          index: number
        ) => ({
          stockItemId: Number(line.stockItemId),
          itemName: line.itemName || line.rawName || "Unknown Item",
          quantity: storedLines[index].qty.toFixed(3),
          rate: storedLines[index].rate.toFixed(2),
          lineTotal: storedLines[index].lineTotal.toFixed(2),
          nativeRate: zwmHistorical.lines[index].nativeRate,
          nativeLineTotal: zwmHistorical.lines[index].nativeLineTotal,
        })
      )
    : undefined;
}
