import { sql } from "drizzle-orm";
import type { FactoryNetPositionAsOf } from "@shared/factoryNetPositionAsOf";
import { db } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { loadFactoryRowsKnownAt } from "../shared/netPositionRowHistoryReader";
import { sqlArray } from "../../../lib/sqlArray";
import { decimal, cents, type DatedPipelineOrder } from "./netPositionHistoricalOtw";

export type OrderRow = {
  id: number;
  customer_name: string;
  order_date: string;
  current_status: string;
  grand_total: string;
  total_qty_bales: number;
  loading_started_at: string | null;
  verified_at: string | null;
  finalized_at: string | null;
  updated_at: string;
  loading_before: boolean;
  verified_before: boolean;
  finalized_before: boolean;
  state_known_before: boolean;
  scanned_qty: string;
  scanned_value: string;
  known_charges: string;
  unknown_scans: string;
  had_charges: boolean;
  had_unknown_restores: boolean;
  unproven_verification: boolean;
  unchanged_since_cutoff: boolean;
};

// On and after the baseline, a recorded order image is a better source than
// inferring yesterday's stage from today's mutable flags and old daybook events.
// It also restores orders subsequently hard-deleted or rewritten. grand_total
// and total_qty_bales come from the same recorded version, avoiding today's
// revised charges and scan prices in an earlier date.
export async function recordedOrdersAt(
  companyId: number,
  scope: FactoryNetPositionAsOf
): Promise<{
  pendingOrders: DatedPipelineOrder[];
  verifiedOrders: DatedPipelineOrder[];
  loadingOrders: DatedPipelineOrder[];
  warnings: string[];
} | null> {
  const snapshot = await loadFactoryRowsKnownAt("customer_orders", companyId, scope);
  if (!snapshot.ready) return null;
  const orders = [...snapshot.rows.values()]
    .filter(
      (row) => row.deleted_at == null && typeof row.order_date === "string" && row.order_date.slice(0, 10) <= scope.asOf
    )
    .sort((a, b) => String(b.order_date).localeCompare(String(a.order_date)) || Number(b.id) - Number(a.id));
  const customerIds = [
    ...new Set(orders.map((row) => Number(row.customer_id)).filter((id) => Number.isSafeInteger(id) && id > 0)),
  ];
  const customerNames = new Map<number, string>();
  if (customerIds.length) {
    const names = resultRows<{ id: number; legal_name: string | null }>(
      await db.execute(sql`SELECT id, legal_name FROM customers
        WHERE company_id = ${companyId} AND id = ANY(${sqlArray(customerIds)})`)
    );
    for (const c of names) if (c.legal_name) customerNames.set(Number(c.id), c.legal_name);
  }
  const pendingOrders: DatedPipelineOrder[] = [];
  const verifiedOrders: DatedPipelineOrder[] = [];
  const loadingOrders: DatedPipelineOrder[] = [];
  const warnings = new Set<string>();
  for (const row of orders) {
    const status = String(row.status ?? "").toUpperCase();
    if (!["PENDING_VERIFICATION", "VERIFIED", "LOADING"].includes(status)) {
      if (!["FINALIZED", "DISPATCHED", "SOLD", "CANCELLED", "DELETED"].includes(status)) {
        warnings.add("HISTORICAL_ORDER_LIFECYCLE_UNVERSIONED");
      }
      continue;
    }
    const resolveRowId = () => {
      const id = Number(row.id);
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error("HISTORICAL_ORDER_ROW_HISTORY_INVALID");
      return id;
    };
    const id = resolveRowId();
    const customerId = Number(row.customer_id);
    const buildPipelineItem = () => {
      const item: DatedPipelineOrder = {
        id,
        customerName: customerNames.get(customerId) ?? `Customer #${customerId}`,
        orderDate: String(row.order_date).slice(0, 10),
        grandTotal: cents(decimal(row.grand_total)),
        totalQtyBales: Number(row.total_qty_bales ?? 0),
      };
      if (!Number.isSafeInteger(item.totalQtyBales) || item.totalQtyBales < 0) {
        throw new Error("HISTORICAL_ORDER_ROW_HISTORY_QUANTITY_INVALID");
      }
      if (status === "VERIFIED") verifiedOrders.push(item);
      else if (status === "LOADING") loadingOrders.push(item);
      else pendingOrders.push(item);
      return item;
    };
    const item = buildPipelineItem();
  }
  return { pendingOrders, verifiedOrders, loadingOrders, warnings: [...warnings] };
}
