import type { PoolClient } from "pg";
import type { TransferRecord, HistoryPage } from "../../../shared/salesTransferTracking";
import { draftOptions, DraftError, type DraftScope } from "./draftCatalog";

export async function tracking(db: PoolClient, scope: DraftScope, search: string, page: number): Promise<HistoryPage> {
  if (!scope.canReview || !scope.costs || scope.locationId !== null)
    throw new DraftError("Unrestricted review access required.");
  const options = await draftOptions(db, scope);
  const { rows } = await db.query<{ company_id: number }>(
    `SELECT company_id FROM user_company_roles WHERE user_id=$1
 AND company_id=ANY($2::int[]) AND role IN ('Admin','Owner') AND assigned_location_id IS NULL`,
    [scope.userId, [...options.properties, ...options.destinations].map((c) => c.id)],
  );
  const ids = rows.map((r) => r.company_id);
  await db.query("SELECT set_config('app.authorized_company_ids',$1,true)", [ids.join(",")]);
  const result = await db.query<TransferRecord>(
    `
 WITH selected AS (
 SELECT o.id,o.order_number AS number,o.currency,m.name AS properties,d.name AS destination,
 p.po_number AS "firstPo",q.po_number AS "secondPo",c.container_number AS container,
 o.destination_company_id,t.id AS trade,t.state AS trade_state,r.state,r.recorded_at
 FROM sales_transfer_orders o
 JOIN companies m ON m.id=o.properties_company_id
 JOIN companies d ON d.id=o.destination_company_id
 JOIN LATERAL (SELECT state,recorded_at FROM sales_transfer_revisions WHERE order_id=o.id ORDER BY version DESC LIMIT 1) r ON true
 LEFT JOIN sales_transfer_links a ON a.order_id=o.id AND a.stage='properties' AND a.po_id IS NOT NULL
 LEFT JOIN purchase_orders p ON p.id=a.po_id AND p.company_id=m.id
 LEFT JOIN sales_transfer_links b ON b.order_id=o.id AND b.stage='destination' AND b.po_id IS NOT NULL
 LEFT JOIN purchase_orders q ON q.id=b.po_id AND q.company_id=d.id
 LEFT JOIN sales_transfer_links l ON l.order_id=o.id AND l.trade_id IS NOT NULL
 LEFT JOIN intercompany_trades t ON t.id=l.trade_id AND t.source_company_id=m.id AND t.destination_company_id=d.id AND t.destination_po_id=q.id
 LEFT JOIN containers c ON c.id=p.container_id AND c.company_id=m.id
 WHERE o.source_company_id=$1 AND m.id=ANY($2::int[]) AND d.id=ANY($2::int[])
 AND strpos(lower(concat_ws(' ',o.order_number,m.name,d.name,p.po_number,q.po_number,c.container_number,o.id)),lower($3::text))>0
 ORDER BY r.recorded_at DESC,o.id LIMIT 26 OFFSET $4
 )
 SELECT s.id,s.number,s.currency,s.properties,s.destination,s."firstPo",s."secondPo",s.container,
 CASE WHEN s.state='reversed' THEN 'Reversed'
 WHEN s.state='draft' THEN 'Draft'
 WHEN s.state='properties_otw' THEN 'Properties OTW'
 WHEN s.trade_state IS DISTINCT FROM 'active' THEN 'Check trade'
 WHEN x.received THEN 'Received'
 WHEN x.receipts IS NOT NULL THEN 'Offload reversed'
 WHEN s.state='received' THEN 'Check receipt'
 ELSE 'Destination OTW' END AS status,
 coalesce(x.receipts,'[]'::jsonb) AS receipts,
 (SELECT jsonb_agg(jsonb_build_object('version',v.version,'action',v.action,'state',v.state,
 'date',v.effective_date,'recorded',v.recorded_at,'actor',v.actor_id,'reason',v.reason,'goods',v.goods_value::text,
 'quantity',(SELECT sum(quantity)::text FROM sales_transfer_lines WHERE order_id=s.id AND version=v.version),
 'charges',(SELECT coalesce(sum(amount),0)::text FROM sales_transfer_charges WHERE order_id=s.id AND version=v.version),
 'vouchers',coalesce((SELECT jsonb_agg(voucher_id ORDER BY voucher_id) FROM sales_transfer_links
 WHERE order_id=s.id AND version=v.version AND voucher_id IS NOT NULL),'[]'::jsonb))
 ORDER BY v.version DESC) FROM sales_transfer_revisions v WHERE v.order_id=s.id) AS revisions
 FROM selected s LEFT JOIN LATERAL (
 SELECT bool_or(ic_linked_receipt_is_active(h.id)) AS received,
 jsonb_agg(jsonb_build_object('id',h.id::text,'active',ic_linked_receipt_is_active(h.id),
 'date',h.posting_date,'location',h.location_id,'cost',h.landed_cost::text,'local',h.local_charge_total::text,
 'inventoryValue',(h.landed_cost+h.local_charge_total)::text,'voucher',h.receipt_voucher_id)
 ORDER BY h.id DESC) AS receipts FROM intercompany_destination_receipts h
 WHERE h.trade_id=s.trade AND h.destination_company_id=s.destination_company_id
 ) x ON true ORDER BY s.recorded_at DESC,s.id`,
    [scope.source, ids, search, page * 25],
  );
  return { source: scope.source, orders: result.rows.slice(0, 25), more: result.rows.length > 25 };
}
