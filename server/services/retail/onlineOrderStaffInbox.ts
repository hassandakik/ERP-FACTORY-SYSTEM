import { isRoleIn, ADMIN_OR_OWNER_ROLES } from "@shared/roleGroups";
import type { Pool } from "pg";
import type { StaffOrder, StaffOrderPage, StaffOrderQuery } from "@shared/retailOnlineOrderStaffContract";

const pageSize = 20;

export function mayManageOnlineOrders(
  context: {
    companyId: number;
    role: string;
    assignedLocationId: number | null;
    posViewOnly: boolean;
  },
  company: number
) {
  return (
    context.companyId === company &&
    context.assignedLocationId === null &&
    !context.posViewOnly &&
    isRoleIn(ADMIN_OR_OWNER_ROLES, context.role)
  );
}

export async function readOnlineOrderInbox(
  pool: Pool,
  company: number,
  filter: StaffOrderQuery
): Promise<StaffOrderPage> {
  // Select a bounded page first; aggregate only its allocations and history. No cost,
  // provider message body, destination, phone challenge or request hash leaves this query.
  const { rows } = await pool.query<StaffOrder>(
    `WITH scoped AS (
       SELECT o.*,CASE WHEN o.status='pending' AND o.expires_at<=statement_timestamp() THEN 'expired' ELSE o.status END AS effective_status
       FROM retail_online_orders o WHERE o.company_id=$1
     ), page AS (
       SELECT * FROM scoped WHERE ($2='all' OR effective_status=$2)
       AND (CASE WHEN $3 ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN id::text=lower($3)
         ELSE ($3='' OR strpos(lower(customer_name),lower($3))>0 OR strpos(phone,$3)>0 OR strpos(id::text,lower($3))>0) END)
       ORDER BY created_at DESC,id DESC LIMIT $4 OFFSET $5
     )
     SELECT o.id,o.customer_name,o.phone,o.area,o.fulfillment,o.address,o.notes,
       o.effective_status AS status,o.created_at,o.expires_at,o.decided_at,
       coalesce(n.state,'not_queued') AS notification_state,coalesce(n.attempts,0) AS notification_attempts,
       coalesce(a.total,0)::int AS total_pieces,coalesce(a.items,'[]'::jsonb) AS allocations,
       coalesce(d.events,'[]'::jsonb) AS decisions,coalesce(f.events,'[]'::jsonb) AS fulfillments
     FROM page o
     LEFT JOIN retail_online_whatsapp_outbox n ON n.company_id=o.company_id AND n.order_id=o.id
     LEFT JOIN LATERAL (
       SELECT sum(a.quantity) AS total,jsonb_agg(jsonb_build_object(
         'variant_id',v.id,'location_id',l.id,'name',p.name,'code',p.code,'color',v.color,'size',v.size,
         'barcode',v.barcode,'location',l.name,'quantity',a.quantity) ORDER BY v.id,l.id) AS items
       FROM retail_online_allocations a
       JOIN retail_product_variants v ON v.id=a.variant_id AND v.company_id=a.company_id
       JOIN retail_products p ON p.id=v.product_id AND p.company_id=v.company_id
       JOIN locations l ON l.id=a.location_id AND l.company_id=a.company_id
       WHERE a.company_id=o.company_id AND a.order_id=o.id
     ) a ON true
     LEFT JOIN LATERAL (
       SELECT jsonb_agg(jsonb_build_object('actor_id',actor_id,'previous_status',previous_status,
         'decision',decision,'reason',reason,'created_at',created_at) ORDER BY id) AS events
       FROM retail_online_order_decisions WHERE company_id=o.company_id AND order_id=o.id
     ) d ON true
     LEFT JOIN LATERAL (
       SELECT jsonb_agg(jsonb_build_object('location_id',location_id,'sale_id',sale_id,'actor_id',actor_id,'created_at',created_at) ORDER BY location_id) AS events
       FROM retail_online_fulfillments WHERE company_id=o.company_id AND order_id=o.id
     ) f ON true ORDER BY o.created_at DESC,o.id DESC`,
    [company, filter.status, filter.search, pageSize + 1, (filter.page - 1) * pageSize]
  );
  return { orders: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
}
