import { toMoney, sumMoney } from "../../../lib/money";
import type { PeriodMovementRow } from "./inwardsMovementSql";

const receiptEvidence = new Set([
  "evidence:intercompany-receipt-settlement",
  "evidence:linked-periodic-original",
  "legacy-linked-receipt",
]);
const lifecycleEvidence =
  /^(evidence:)(intercompany-periodic-stock-hold(?:-restore)?|intercompany-receipt-settlement-reversal|linked-receipt-partial-return|ic-return-reopen|ic-receipt-amendment-.*)$/;

export function classifyMovement(row: PeriodMovementRow) {
  const qty = toMoney(row.quantity);
  if (
    qty.isZero() ||
    /^(evidence:)(silent-|voided:|stock-transfer|optional-toggle|pos-edit|stock-adjustment-(edit|delete)|voucher-delete)/.test(
      row.source
    ) ||
    lifecycleEvidence.test(row.source)
  )
    return "bridge";
  if (qty.lt(0)) return "outward";
  if (row.source === "offload") return "container-offload";
  if (receiptEvidence.has(row.source)) return "linked-receipt";
  if (row.source === "transfer-in") return "transfer-in";
  if (row.source === "customer-return" || row.source === "sale") return "customer-return";
  if (row.source === "production") return "production";
  if (row.source === "adjustment") return "positive-adjustment";
  return "other-receipt";
}

export type ReceiptCategory = Exclude<ReturnType<typeof classifyMovement>, "bridge" | "outward">;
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
    evidenceWarnings: [
      ...(inwardRows.some((r) => r.basis !== "posted") ? ["LEGACY_COST_FALLBACK"] : []),
      ...(inwardRows.some((r) => toMoney(r.value).lt(0)) ? ["NEGATIVE_RECEIPT_COST"] : []),
      ...(inwardRows.some((r) => toMoney(r.value).isZero()) ? ["ZERO_RECEIPT_COST_REVIEW"] : []),
      ...(inwardRows.some((r) => !r.uom) ? ["UNKNOWN_RECEIPT_UOM"] : []),
      ...(inwardRows.some((r) => classifyMovement(r) === "other-receipt")
        ? ["OTHER_RECEIPTS_REQUIRE_SOURCE_REVIEW"]
        : []),
    ],
  };
}
