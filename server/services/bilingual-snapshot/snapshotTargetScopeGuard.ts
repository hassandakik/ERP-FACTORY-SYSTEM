// Extracted from ./factoryBilingualSnapshotService.ts
import { sql, type SQL } from "drizzle-orm";
import { sqlArray } from "../../lib/sqlArray";

export interface FactoryBilingualSnapshotTarget {
  table: string;
  arabicColumn: string;
  englishColumn: string;
  companyExpression: string;
  productIdExpression: string;
  articleCodeExpression: string;
  finalizedExpression?: string;
  /** Rows a database trigger refuses to change; one of them would reject the whole update. */
  lockedExpression?: string;
}

export interface FactoryBilingualSnapshotScope {
  orderId?: number;
  /** Exact customer_order_bales row changed by a compact bale scan. */
  orderBaleId?: number;
  /** Exact customer_order_lines row recalculated by a compact bale scan. */
  orderLineId?: number;
  proformaId?: number;
  baleId?: number;
  /** The factory_bales rows changed by one bulk edit. */
  baleIds?: readonly number[];
  posSaleId?: number;
  v3LoadId?: number;
  invoiceLoadingId?: number;
  dispatchBatchId?: number;
  recodeSessionId?: number;
}

export function positiveScopeId(value: number | undefined): number | null {
  return Number.isSafeInteger(value) && Number(value) > 0 ? Number(value) : null;
}

export function snapshotTargetScopeGuard(
  scope: FactoryBilingualSnapshotScope | undefined,
  item: FactoryBilingualSnapshotTarget
): SQL | null {
  if (!scope) return sql`true`;

  // A single successful bale scan changes exactly one order-bale row and
  // one recalculated order-line row. Prefer those exact ids over the generic
  // order scope so the synchronous response middleware does not re-scan every
  // linked order snapshot after each physical scan.
  const orderBaleId = positiveScopeId(scope.orderBaleId);
  if (orderBaleId && item.table === "customer_order_bales") return sql`t.id=${orderBaleId}`;

  const orderLineId = positiveScopeId(scope.orderLineId);
  if (orderLineId && item.table === "customer_order_lines") return sql`t.id=${orderLineId}`;

  // When exact scan ids are present, all unrelated order snapshot targets must
  // be skipped. The scope is intentionally narrow: history/removal/expected
  // rows are not changed by adding one bale to a loading.
  if (orderBaleId || orderLineId) return null;

  const orderId = positiveScopeId(scope.orderId);
  if (
    orderId &&
    [
      "customer_order_lines",
      "customer_order_bales",
      "customer_order_bales_history",
      "customer_order_expected_lines",
      "customer_order_bale_removals",
    ].includes(item.table)
  ) {
    return sql`t.order_id=${orderId}`;
  }

  const proformaId = positiveScopeId(scope.proformaId);
  if (proformaId && item.table === "customer_proforma_lines") return sql`t.proforma_id=${proformaId}`;

  const baleId = positiveScopeId(scope.baleId);
  if (baleId && item.table === "factory_bales") return sql`t.id=${baleId}`;

  const posSaleId = positiveScopeId(scope.posSaleId);
  if (posSaleId && item.table === "factory_pos_sale_items") return sql`t.sale_id=${posSaleId}`;

  return resolveLoadScope(scope, item);
}

function resolveLoadScope(scope: FactoryBilingualSnapshotScope, item: FactoryBilingualSnapshotTarget) {
  const v3LoadId = positiveScopeId(scope.v3LoadId);
  if (v3LoadId && item.table === "factory_v3_load_bales") return sql`t.load_id=${v3LoadId}`;

  const invoiceLoadingId = positiveScopeId(scope.invoiceLoadingId);
  if (invoiceLoadingId && item.table === "factory_invoice_loading_bales") return sql`t.loading_id=${invoiceLoadingId}`;

  const dispatchBatchId = positiveScopeId(scope.dispatchBatchId);
  if (dispatchBatchId && item.table === "customer_dispatch_bale_scans") return sql`t.batch_id=${dispatchBatchId}`;

  const recodeSessionId = positiveScopeId(scope.recodeSessionId);
  if (recodeSessionId && item.table === "bale_recode_items") return sql`t.session_id=${recodeSessionId}`;

  return null;
}

/** The bales of one bulk edit; null for every other scope and table. */
export function bulkBaleScopeGuard(
  scope: FactoryBilingualSnapshotScope | undefined,
  item: FactoryBilingualSnapshotTarget
): SQL | null {
  if (!scope?.baleIds?.length || item.table !== "factory_bales") return null;
  return sql`t.id=ANY(${sqlArray([...scope.baleIds])})`;
}
