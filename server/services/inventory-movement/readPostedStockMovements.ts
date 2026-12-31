import { sql } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../db";
import { MoneyDecimal as D, toMoney } from "../../lib/money";
import type { StockMovementTx } from "./fetchStockMovementRows";
import { receiptAmendmentMovementSql } from "./receiptAmendmentMovementSql";

type PostedLine = {
  day: string;
  reference: string;
  kind: string;
  voucher_id: number | null;
  po_id: number | null;
  qty: string;
  cost: string;
  selling: string | null;
};

type MovementScope = {
  companyId: number;
  stockItemId: number;
  locationId: number | null;
  fromDate: string | null;
  toDate: string | null;
  toDateExclusive: boolean;
};

const receiptEvidence = sql`
    -- Excel receipts post an explicit reversal on the original day. Keep
    -- incomplete pairs visible and never match a re-receipt by container name.
    canceled_settlements AS (
      SELECT e.source_id, e.location_id, e.movement_date
        FROM dated_evidence e
        JOIN intercompany_destination_receipts r ON e.source_id = r.id::text
          AND r.destination_company_id = e.company_id AND r.location_id = e.location_id
          AND r.accounting_basis = 'git'
        JOIN intercompany_audit_events a ON a.event_key = 'ic-linked-receipt-reversed:' || r.id
          AND a.event_type = 'intercompany-linked-receipt-reversed' AND a.relationship_id = r.relationship_id
          AND a.payload->>'destinationCompanyId' = e.company_id::text
          AND a.payload->>'postingDate' = e.movement_date::text
       WHERE e.source_type IN ('intercompany-receipt-settlement', 'intercompany-receipt-settlement-reversal')
       GROUP BY e.source_id, e.location_id, e.movement_date
      HAVING COUNT(*) = 2
         AND BOOL_OR(e.source_type = 'intercompany-receipt-settlement' AND e.quantity_delta > 0)
         AND BOOL_OR(e.source_type = 'intercompany-receipt-settlement-reversal' AND e.quantity_delta < 0)
         AND SUM(e.quantity_delta) = 0 AND SUM(e.value_delta) = 0
    ),
    -- A same-day permanent void is a reporting no-op only when the exact
    -- dated receipt and all its hold/restore entries net to zero. A plain
    -- suspension has no void event, and a repost owns a different receipt ID.
    canceled_receipt_evidence AS (
      SELECT e.source_id, e.location_id, e.movement_date
        FROM dated_evidence e
        JOIN intercompany_destination_receipts r ON e.source_id = r.id::text
          AND r.destination_company_id = e.company_id AND r.location_id = e.location_id
          AND r.accounting_basis = 'historical-periodic'
        JOIN intercompany_audit_events a ON a.event_key = 'ic-linked-receipt-reversed:' || r.id
          AND a.event_type = 'intercompany-linked-receipt-reversed'
          AND a.relationship_id = r.relationship_id
          AND a.payload->>'mode' = 'periodic-same-day-void'
          AND a.payload->>'postingDate' = e.movement_date::text
       WHERE e.source_type IN ('intercompany-receipt-settlement', 'linked-periodic-original',
                               'intercompany-periodic-stock-hold', 'intercompany-periodic-stock-hold-restore')
       GROUP BY e.source_id, e.location_id, e.movement_date
      HAVING COUNT(*) FILTER (WHERE e.source_type IN ('intercompany-receipt-settlement', 'linked-periodic-original')
                              AND e.quantity_delta > 0) = 1
         AND BOOL_OR(e.source_type = 'intercompany-periodic-stock-hold' AND e.quantity_delta < 0)
         AND SUM(e.quantity_delta) = 0 AND SUM(e.value_delta) = 0
    ),
    -- Restores can use the same source type as holds. Match by signed
    -- quantity and exact value within this item, location, receipt and day.
    ${receiptAmendmentMovementSql},
    report_evidence AS (
      SELECT e.movement_date, e.source_number, e.source_type, e.quantity_delta, e.value_delta,
             r.id AS receipt_id, r.relationship_id, r.destination_company_id,
             r.id IS NOT NULL AND e.source_type IN
               ('intercompany-periodic-stock-hold', 'intercompany-periodic-stock-hold-restore') AS is_hold
        FROM dated_evidence e
        LEFT JOIN public.ic_receipt_amendment_effective amendment
          ON e.source_type='ic-receipt-amendment-receipt' AND e.source_id=amendment.partial_revision_id::text
          AND e.company_id=amendment.destination_company_id AND e.location_id=amendment.location_id
        LEFT JOIN intercompany_destination_receipts r
          ON (e.source_type IN ('intercompany-receipt-settlement', 'linked-periodic-original',
                               'intercompany-periodic-stock-hold', 'intercompany-periodic-stock-hold-restore')
          AND r.id::text = e.source_id OR r.id=amendment.receipt_id) AND r.destination_company_id = e.company_id AND r.location_id = e.location_id
        LEFT JOIN canceled_receipt_evidence c
          ON c.source_id = e.source_id AND c.location_id = e.location_id AND c.movement_date = e.movement_date
          AND r.id IS NOT NULL
        LEFT JOIN canceled_settlements s
          ON s.source_id = e.source_id AND s.location_id = e.location_id AND s.movement_date = e.movement_date
          AND e.source_type IN ('intercompany-receipt-settlement', 'intercompany-receipt-settlement-reversal')
       WHERE c.source_id IS NULL AND s.source_id IS NULL
         -- Silent adjustments change the live reporting baseline, not visible stock turnover.
         AND e.source_type NOT IN ('silent-production', 'silent-consumption')
         AND NOT EXISTS(SELECT 1 FROM amendment_incomplete_or_unique a WHERE e.id IN(a.original_id,a.inverse_id))
    ),
    visible_evidence AS (
      SELECT movement_date, source_number, source_type, quantity_delta, value_delta,
             receipt_id, relationship_id, destination_company_id
        FROM report_evidence WHERE NOT is_hold
      UNION ALL
      SELECT movement_date, MIN(source_number), NULL, SUM(quantity_delta), SUM(value_delta),
             receipt_id, relationship_id, destination_company_id
        FROM report_evidence WHERE is_hold
       GROUP BY receipt_id, relationship_id, destination_company_id, movement_date,
                ABS(quantity_delta), CASE WHEN quantity_delta < 0 THEN -value_delta ELSE value_delta END
      HAVING SUM(quantity_delta) <> 0 OR SUM(value_delta) <> 0
    )
`;

export async function readPostedStockMovements(
  scope: MovementScope,
  executor: DatabaseOrTransaction = db
): Promise<StockMovementTx[]> {
  const { companyId, stockItemId, locationId, fromDate, toDate, toDateExclusive } = scope;
  // Use the same location set as the live inventory anchor. A transfer inside
  // the set nets to zero; a transfer across its boundary still changed stock.
  const result = await executor.execute<PostedLine>(sql`
    WITH p AS (SELECT ${companyId}::int cid, ${stockItemId}::int item, ${locationId}::int loc,
                      ${fromDate}::date since, ${toDate}::date until, ${toDateExclusive}::boolean exclusive),
    scope AS (
      SELECT l.id FROM locations l, p
       WHERE l.company_id = p.cid AND l.deleted_at IS NULL AND (p.loc IS NULL OR l.id = p.loc)
    ),
    posted_vouchers AS NOT MATERIALIZED (
      SELECT v.*, COALESCE(v.effective_date, v.voucher_date) AS movement_day
        FROM vouchers v, p WHERE v.company_id = p.cid AND v.deleted_at IS NULL AND NOT v.optional
    ),
    dated_evidence AS (
      SELECT e.* FROM inventory_value_movements e JOIN scope l ON l.id = e.location_id, p
       WHERE e.company_id = p.cid AND e.stock_item_id = p.item
         AND (p.since IS NULL OR e.movement_date >= p.since)
         AND (p.until IS NULL OR CASE WHEN p.exclusive THEN e.movement_date < p.until ELSE e.movement_date <= p.until END)
    ),
    ${receiptEvidence},
    lines(day, container_number, reference, kind, voucher_id, po_id, qty, cost, selling) AS (
      SELECT v.movement_day, NULL::text, v.voucher_number, COALESCE(v.voucher_type, 'Sales'), v.id, NULL::int,
             -i.quantity, -SIGN(i.quantity) * ABS(COALESCE(i.value_moved, i.total_cost, i.quantity * i.cost_price, 0)),
             COALESCE(i.total_sales, i.quantity * i.selling_price, 0)
        FROM sales_items i JOIN posted_vouchers v ON v.id = i.voucher_id
        JOIN scope l ON l.id = v.location_id, p WHERE i.stock_item_id = p.item
      UNION ALL
      SELECT COALESCE(c.offload_date, o.offloaded_at::date), NULL::text, c.container_number, 'Container Offload',
             NULL::int, NULL::int, i.quantity,
             SIGN(i.quantity) * ABS(COALESCE(i.value_moved, i.total_value, i.quantity * i.rate, 0)), NULL::numeric
        FROM container_offload_items i JOIN container_offloads o ON o.id = i.offload_id
        JOIN containers c ON c.id = o.container_id JOIN scope l ON l.id = o.location_id, p
       WHERE c.company_id = p.cid AND c.deleted_at IS NULL AND NOT o.optional AND i.stock_item_id = p.item
      UNION ALL
      SELECT v.movement_day, NULL::text, v.voucher_number, v.voucher_type, v.id, NULL::int, direction.qty,
             SIGN(direction.qty) * ABS(COALESCE(i.value_moved, i.total_amount, i.quantity * i.rate, 0)), NULL::numeric
        FROM stock_adjustment_items i JOIN stock_adjustment_vouchers a ON a.id = i.adjustment_id
        JOIN posted_vouchers v ON v.id = a.voucher_id JOIN scope l ON l.id = a.location_id
        CROSS JOIN LATERAL (SELECT CASE LOWER(TRIM(a.adjustment_type))
          WHEN 'consumption' THEN -ABS(i.quantity)
          WHEN 'production' THEN ABS(i.quantity)
          ELSE i.quantity END AS qty) direction, p
       WHERE i.stock_item_id = p.item
      UNION ALL
      SELECT v.movement_day, NULL::text, v.voucher_number, v.voucher_type, v.id, NULL::int,
             i.quantity * CASE WHEN v.voucher_type = 'Credit Note' THEN 1 ELSE -1 END,
             ABS(COALESCE(i.value_moved, i.quantity * i.inventory_cost, 0)) *
               CASE WHEN v.voucher_type = 'Credit Note' THEN 1 ELSE -1 END, NULL::numeric
        FROM credit_note_items i JOIN posted_vouchers v ON v.id = i.voucher_id
        JOIN scope l ON l.id = i.location_id, p WHERE i.stock_item_id = p.item
      UNION ALL
      SELECT v.movement_day, NULL::text, v.voucher_number,
             CASE WHEN target.id IS NULL THEN 'Stock Transfer Out' ELSE 'Stock Transfer In' END,
             v.id, NULL::int,
             i.quantity * CASE WHEN target.id IS NULL THEN -1 ELSE 1 END,
             ABS(COALESCE(i.value_moved, i.total_amount, i.quantity * i.rate, 0)) *
               CASE WHEN target.id IS NULL THEN -1 ELSE 1 END, NULL::numeric
        FROM stock_transfer_items i JOIN stock_transfer_vouchers t ON t.id = i.transfer_id
        JOIN posted_vouchers v ON v.id = t.voucher_id
        LEFT JOIN scope source ON source.id = i.source_location_id
        LEFT JOIN scope target ON target.id = t.destination_location_id, p
       WHERE i.stock_item_id = p.item AND (source.id IS NULL) <> (target.id IS NULL)
      UNION ALL
      SELECT e.movement_date, NULLIF(TRIM(a.source_reference), ''), e.source_number,
             CASE WHEN e.receipt_id IS NOT NULL THEN 'Container Offload' ELSE e.source_type END, NULL::int, NULL::int,
             COALESCE(e.quantity_delta, 0), e.value_delta, NULL::numeric
        FROM visible_evidence e
        LEFT JOIN intercompany_audit_events a
          ON a.event_key = 'ic-destination-stock-received:' || e.receipt_id
          AND a.event_type = 'intercompany-destination-stock-received' AND a.relationship_id = e.relationship_id
          AND a.payload->>'destinationCompanyId' = e.destination_company_id::text
    )
    SELECT day::text, COALESCE(container_number, reference) AS reference, kind, voucher_id, po_id, qty::text, cost::text, selling::text
      FROM lines, p
     WHERE (p.since IS NULL OR day >= p.since)
       AND (p.until IS NULL OR CASE WHEN p.exclusive THEN day < p.until ELSE day <= p.until END)
     ORDER BY day, voucher_id NULLS FIRST, lines.reference, qty, cost
  `);
  return result.rows.map(asMovement);
}

const D_ZERO = toMoney(0);
type Amount = ReturnType<typeof toMoney>;
const price = (amount: Amount, qty: Amount) => (qty.gt(0) ? amount.div(qty).toNumber() : 0);

function lineAmounts(row: PostedLine) {
  const qty = toMoney(row.qty);
  const cost = toMoney(row.cost);
  const sale = row.selling === null ? null : toMoney(row.selling);
  const inQty = D.max(qty, 0);
  const outQty = D.max(qty.negated(), 0);
  const inCost = inQty.isZero() ? D_ZERO : cost;
  const outCost = outQty.isZero() ? D_ZERO : cost.negated();
  const selling = sale?.toNumber();
  const saleValue = outQty.isZero() ? undefined : selling;
  return { qty, cost, sale, inQty, outQty, inCost, outCost, selling, saleValue };
}

function asMovement(row: PostedLine): StockMovementTx {
  const { qty, cost, sale, inQty, outQty, inCost, outCost, selling, saleValue } = lineAmounts(row);
  return {
    date: row.day,
    particulars: row.reference,
    vchType: row.kind,
    voucherId: row.voucher_id,
    poId: row.po_id,
    inwardQty: inQty.toNumber(),
    inwardRate: price(inCost, inQty),
    inwardValue: inCost.toNumber(),
    outwardQty: outQty.toNumber(),
    outwardRate: price(outCost, outQty),
    outwardValue: outCost.toNumber(),
    costOnlyDelta: qty.isZero() ? cost.toNumber() : 0,
    saleValue,
    isPOS: /pos/i.test(row.kind),
    posSellingRate: price(sale ?? D_ZERO, outQty),
    posSellingValue: selling ?? 0,
  };
}
