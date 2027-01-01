import { toMoney, sumMoney } from "../../../lib/money";
import type { PeriodMovementRow } from "./inwardsMovementSql";

export type ReceiptCategory =
  | "container-offload"
  | "linked-receipt"
  | "transfer-in"
  | "customer-return"
  | "production"
  | "positive-adjustment"
  | "other-receipt";
const RECEIPT_KINDS: ReadonlyMap<string, ReceiptCategory> = new Map([
  ["offload", "container-offload"],
  ["evidence:intercompany-receipt-settlement", "linked-receipt"],
  ["evidence:linked-periodic-original", "linked-receipt"],
  ["legacy-linked-receipt", "linked-receipt"],
  ["transfer-in", "transfer-in"],
  ["customer-return", "customer-return"],
  ["sale", "customer-return"],
  ["production", "production"],
  ["adjustment", "positive-adjustment"],
]);
const lifecycleEvidence =
  /^(evidence:)(intercompany-periodic-stock-hold(?:-restore)?|intercompany-receipt-settlement-reversal|linked-receipt-partial-return|ic-return-reopen|ic-receipt-amendment-.*)$/;

export function classifyMovement(row: PeriodMovementRow): ReceiptCategory | "bridge" | "outward" {
  const qty = toMoney(row.quantity);
  if (
    qty.isZero() ||
    /^(evidence:)(silent-|voided:|stock-transfer|optional-toggle|pos-edit|stock-adjustment-(edit|delete)|voucher-delete)/.test(
      row.source
    ) ||
    lifecycleEvidence.test(row.source)
  )
    return "bridge";
  return qty.lt(0) ? "outward" : (RECEIPT_KINDS.get(row.source) ?? "other-receipt");
}

export type InwardItem = { stockItemId: number; stockGroupId: number | null; uom: string };
export type ScopedMovement = PeriodMovementRow & InwardItem;

function amount(rows: PeriodMovementRow[]) {
  return {
    quantity: sumMoney(rows.map((r) => r.quantity)).toFixed(),
    value: sumMoney(rows.map((r) => r.value)).toFixed(),
    lines: rows.length,
    legacyCostLines: rows.filter((r) => r.basis !== "posted").length,
    negativeValueLines: rows.filter((r) => toMoney(r.quantity).gt(0) && toMoney(r.value).lt(0)).length,
  };
}

function receiptWarnings(rows: readonly ScopedMovement[]): string[] {
  const found = (test: (row: ScopedMovement) => boolean, warning: string) => (rows.some(test) ? [warning] : []);
  return [
    ...found((row) => row.basis !== "posted", "LEGACY_COST_FALLBACK"),
    ...found((row) => toMoney(row.value).lt(0), "NEGATIVE_RECEIPT_COST"),
    ...found((row) => toMoney(row.value).isZero(), "ZERO_RECEIPT_COST_REVIEW"),
    ...found((row) => !row.uom, "UNKNOWN_RECEIPT_UOM"),
    ...found((row) => classifyMovement(row) === "other-receipt", "OTHER_RECEIPTS_REQUIRE_SOURCE_REVIEW"),
  ];
}

export function summarizeInwards(rows: ScopedMovement[]) {
  const seen = new Set<string>();
  const buckets = new Map<string, ScopedMovement[]>();
  const bridge: ScopedMovement[] = [];
  const outward: ScopedMovement[] = [];
  for (const row of rows) {
    const key = `${row.source}:${row.lineId}`;
    if (seen.has(key)) throw new Error("STOCK_PERIOD_DUPLICATE_MOVEMENT");
    seen.add(key);
    const category = classifyMovement(row);
    if (category === "bridge") bridge.push(row);
    else if (category === "outward") outward.push(row);
    else {
      const id = JSON.stringify([row.locationId, row.stockItemId, category]);
      const list = buckets.get(id) ?? [];
      list.push(row);
      buckets.set(id, list);
    }
  }
  const receipts = [...buckets.values()].map((records) => {
    const row = records[0];
    const totals = amount(records);
    return {
      locationId: row.locationId,
      stockItemId: row.stockItemId,
      stockGroupId: row.stockGroupId,
      uom: row.uom,
      category: classifyMovement(row) as ReceiptCategory,
      ...totals,
      rate: toMoney(totals.value).div(totals.quantity).toFixed(),
    };
  });
  const inwardRows = [...buckets.values()].flat();
  const byUom = [...new Set(inwardRows.map((r) => r.uom))].sort().map((uom) => ({
    uom,
    ...amount(inwardRows.filter((r) => r.uom === uom)),
  }));
  return {
    receipts,
    byUom,
    totalValue: sumMoney(inwardRows.map((r) => r.value)).toFixed(),
    bridge,
    bridgeValue: sumMoney(bridge.map((r) => r.value)).toFixed(),
    outward,
    evidenceWarnings: receiptWarnings(inwardRows),
  };
}
