import { toMoney } from "../../../lib/money";
import { classifyMovement, type ScopedMovement } from "./inwardsMath";
import type { OpeningRow } from "./openingBalanceMath";
import { outwardCategory } from "./outwardsMath";
import { returnAmounts, saleAmounts } from "./profitabilityMath";
import type { ReportDirection, ReportLine, ReportPlace, ReportSales } from "./reportRow";

export type ErpItem = { code: string; name: string; groupName: string; uom: string };
export type ErpNames = { items: ReadonlyMap<number, ErpItem>; locations: ReadonlyMap<number, string> };

const isTransfer = (row: ScopedMovement) => row.source === "transfer-in" || row.source === "transfer-out";
const saved = (value: string | null | undefined) => (value == null ? null : toMoney(value));

/** Transfer lines whose two ends are both in the selection. Both legs carry the same line id. */
export function internalTransferLines(rows: readonly ScopedMovement[]): Set<number> {
  const arrived = new Set(rows.filter((row) => row.source === "transfer-in").map((row) => row.lineId));
  return new Set(
    rows.filter((row) => row.source === "transfer-out" && arrived.has(row.lineId)).map((row) => row.lineId)
  );
}

function salesOf(row: ScopedMovement): ReportSales | null {
  const quantity = toMoney(row.quantity);
  const amounts = { amount: saved(row.documentValue), cost: saved(row.commercialCost) };
  if (row.source === "sale") return saleAmounts({ quantity: quantity.negated(), ...amounts });
  if (row.source === "customer-return") return returnAmounts({ quantity, ...amounts });
  // Transfers, consumption, adjustments, debit notes and supplier returns move stock but are not sales.
  return null;
}

function directionOf(row: ScopedMovement, internal: ReadonlySet<number>): ReportDirection {
  const category = classifyMovement(row);
  if (category === "bridge") return "adjustments";
  const within = isTransfer(row) && internal.has(row.lineId);
  if (category === "outward") return within ? "internalOut" : "outwards";
  return within ? "internalIn" : "inwards";
}

export function erpPlace(locationId: number, stockItemId: number, names: ErpNames): ReportPlace {
  const item = names.items.get(stockItemId);
  return {
    locationId,
    locationName: names.locations.get(locationId) ?? "",
    itemId: stockItemId,
    itemKind: "item",
    code: item?.code ?? "",
    name: item?.name ?? "",
    groupName: item?.groupName ?? "",
    uom: (item?.uom ?? "").trim().toUpperCase(),
  };
}

export function erpOpening(rows: readonly OpeningRow[], names: ErpNames) {
  return rows.map((row) => ({
    place: erpPlace(row.locationId, row.stockItemId, names),
    amount: { quantity: toMoney(row.quantity), value: toMoney(row.carryingValue) },
  }));
}

export function erpReportLines(movements: readonly ScopedMovement[], names: ErpNames): ReportLine[] {
  const internal = internalTransferLines(movements);
  return movements.map((row) => {
    if (row.locationId === null) throw new Error("STOCK_CLOSING_UNALLOCATED_MOVEMENT");
    const direction = directionOf(row, internal);
    const sign = direction === "outwards" || direction === "internalOut" ? -1 : 1;
    const kind = classifyMovement(row) === "bridge" ? row.source : (outwardCategory(row) ?? classifyMovement(row));
    return {
      place: erpPlace(row.locationId, row.stockItemId, names),
      direction,
      category: direction.startsWith("internal") ? `internal-${kind}` : kind,
      day: row.day,
      sourceKey: `${row.source}:${row.lineId}`,
      voucherId: row.voucherId ?? null,
      document: null,
      quantity: toMoney(row.quantity).times(sign),
      value: toMoney(row.value).times(sign),
      sales: salesOf(row),
    };
  });
}
