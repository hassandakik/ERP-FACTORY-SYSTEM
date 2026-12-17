import { onlineOrderPath } from "../../../shared/retailOnlineOrderLink";
import type { PoolClient } from "pg";

type OrderDetails = {
  id: string;
  company_id: number;
  customer_name: string;
  phone: string;
  area: string;
  fulfillment: string;
  address: string | null;
  notes: string | null;
  expires_at: Date;
  company_name: string;
};
type OrderedItem = {
  category: string;
  size: string;
  color: string;
  quantity: string;
};

// Flatten user and catalog text so it cannot create counterfeit message fields.
const field = (value: string, limit: number) =>
  value
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);

export function renderOrderMessage(order: OrderDetails, items: OrderedItem[]) {
  const lines = items.map(
    (item) =>
      `- Category: ${field(item.category, 48)} | Color: ${field(item.color, 32)} | Size: ${field(item.size, 32)} | Qty ${item.quantity}`
  );
  return [
    "NEW ONLINE RETAIL ORDER — pending review",
    `Store: ${field(order.company_name, 100)}`,
    `Customer: ${field(order.customer_name, 120)}`,
    `Phone: ${order.phone}`,
    `Area: ${field(order.area, 160)}`,
    `Fulfillment: ${order.fulfillment}`,
    ...(order.address ? [`Address: ${field(order.address, 500)}`] : []),
    ...(order.notes ? [`Notes: ${field(order.notes, 1000)}`] : []),
    "",
    ...lines,
    `Total pieces: ${items.reduce((sum, i) => sum + Number(i.quantity), 0)}`,
    `Reserved until: ${order.expires_at.toISOString()} (UTC)`,
    `View order: https://www.hmdinternationalgroup.com${onlineOrderPath(order.id, order.company_id)}`,
  ].join("\n");
}

/** Snapshot the committed basket's display data inside the reservation transaction. */
export async function enqueueOrderNotification(client: PoolClient, company: number, orderId: string) {
  const order = await client.query<OrderDetails>(
    `SELECT o.id,o.company_id,o.customer_name,o.phone,o.area,o.fulfillment,o.address,o.notes,o.expires_at,c.name AS company_name
     FROM retail_online_orders o JOIN companies c ON c.id=o.company_id
     WHERE o.company_id=$1 AND o.id=$2`,
    [company, orderId]
  );
  const items = await client.query<OrderedItem>(
    `SELECT COALESCE(NULLIF(p.category,''),p.name) AS category,v.size,v.color,sum(a.quantity) AS quantity
     FROM retail_online_allocations a
     JOIN retail_product_variants v ON v.id=a.variant_id AND v.company_id=a.company_id
     JOIN retail_products p ON p.id=v.product_id AND p.company_id=v.company_id
     WHERE a.company_id=$1 AND a.order_id=$2
     GROUP BY v.id,p.id ORDER BY v.id`,
    [company, orderId]
  );
  await client.query("INSERT INTO retail_online_whatsapp_outbox(company_id,order_id,message) VALUES ($1,$2,$3)", [
    company,
    orderId,
    renderOrderMessage(order.rows[0], items.rows),
  ]);
}
