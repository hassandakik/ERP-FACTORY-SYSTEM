import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { enqueueOrderNotification } from "./onlineOrderNotificationMessage";

const id = z.number().int().positive().max(2147483647);
export const checkout = z
  .object({
    requestId: z.string().uuid(),
    name: z.string().trim().min(1).max(120),
    phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
    area: z.string().trim().min(1).max(160),
    fulfillment: z.enum(["delivery", "pickup"]),
    address: z.string().trim().min(1).max(500).optional(),
    notes: z.string().trim().max(1000).optional(),
    items: z
      .array(z.object({ variantId: id, quantity: id }).strict())
      .min(1)
      .max(100),
  })
  .strict()
  .refine((o) => o.fulfillment === "pickup" || !!o.address, "Delivery address required")
  .refine((o) => new Set(o.items.map((i) => i.variantId)).size === o.items.length, "Duplicate variant");
type Checkout = z.infer<typeof checkout>;
type Receipt = { id: string; expires_at: Date; status: string };

export async function onlineOrderTransaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function lockStock(client: PoolClient, company: number, items: Checkout["items"]) {
  const locked = await client.query<{ id: number }>(
    `SELECT i.id FROM retail_variant_inventory i
     JOIN locations l ON l.company_id=i.company_id AND l.id=i.location_id AND l.active
     JOIN retail_product_variants v ON v.company_id=i.company_id AND v.id=i.variant_id AND v.active
     JOIN retail_products p ON p.company_id=v.company_id AND p.id=v.product_id AND p.active
     JOIN companies c ON c.id=i.company_id AND c.active AND c.company_type='retail'
     WHERE i.company_id=$1 AND i.variant_id=ANY($2::int[]) AND i.quantity>=1
     ORDER BY i.variant_id,i.location_id FOR UPDATE OF i FOR SHARE OF v,p,l,c`,
    [company, items.map((i) => i.variantId)]
  );
  // A separate statement sees reservations committed while waiting on row locks.
  // Only rows actually locked above may participate, including during new receipts.
  return locked.rows.map((r) => r.id);
}

async function allocate(
  client: PoolClient,
  company: number,
  order: string,
  items: Checkout["items"],
  locked: number[]
) {
  const result = await client.query<{ variant_id: number; allocated: string }>(
    `WITH demand AS (
       SELECT * FROM unnest($3::int[],$4::int[]) AS d(variant_id,needed)
     ), supply AS (
       SELECT i.variant_id,i.location_id,v.selling_price,d.needed,
              greatest(0,floor(i.quantity-coalesce(h.reserved,0))) AS available
       FROM retail_variant_inventory i JOIN demand d USING(variant_id)
       JOIN retail_product_variants v ON v.company_id=i.company_id AND v.id=i.variant_id
       LEFT JOIN retail_active_holds h ON h.company_id=i.company_id AND h.location_id=i.location_id
         AND h.variant_id=i.variant_id
       WHERE i.company_id=$1 AND i.id=ANY($5::int[])
     ), plan AS (
       SELECT *, least(available,needed-coalesce(sum(available) OVER
         (PARTITION BY variant_id ORDER BY location_id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0)) AS take
       FROM supply
     ), saved AS (
       INSERT INTO retail_online_allocations(company_id,order_id,variant_id,location_id,quantity,unit_price)
       SELECT $1,$2,variant_id,location_id,take,selling_price FROM plan WHERE take>0
       RETURNING variant_id,quantity
     ) SELECT variant_id,sum(quantity) AS allocated FROM saved GROUP BY variant_id`,
    [company, order, items.map((i) => i.variantId), items.map((i) => i.quantity), locked]
  );
  const totals = new Map(result.rows.map((r) => [r.variant_id, Number(r.allocated)]));
  if (items.some((i) => totals.get(i.variantId) !== i.quantity)) throw new Error("Insufficient available stock");
}

// Internal service. Callers supply trusted tenant scope and validated E.164 phone.
// Public production checkout requires phone verification in Phase 4.
export async function reserveOnlineOrder(
  pool: Pool,
  company: number,
  input: unknown,
  authorize?: (client: PoolClient, company: number, phone: string, requestId: string) => Promise<void>
) {
  id.parse(company);
  const o = checkout.parse(input);
  o.items.sort((a, b) => a.variantId - b.variantId);
  const hash = createHash("sha256").update(JSON.stringify(o)).digest("hex");
  return onlineOrderTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock($1::int,hashtext($2))", [company, o.phone]);
    if (authorize) await authorize(client, company, o.phone, o.requestId);
    const prior = await client.query<Receipt & { request_hash: string }>(
      `SELECT id,expires_at,request_hash,
       CASE WHEN status='pending' AND expires_at<=statement_timestamp() THEN 'expired' ELSE status END AS status
       FROM retail_online_orders WHERE company_id=$1 AND request_id=$2`,
      [company, o.requestId]
    );
    const existing = prior.rows[0];
    if (existing) {
      if (existing.request_hash !== hash) throw new Error("Order request conflict");
      return { id: existing.id, expires_at: existing.expires_at, status: existing.status };
    }
    const pending = await client.query(
      `SELECT 1 FROM retail_online_orders WHERE company_id=$1 AND phone=$2
       AND status='pending' AND expires_at>statement_timestamp()`,
      [company, o.phone]
    );
    if (pending.rowCount) throw new Error("Pending order already exists");
    const locked = await lockStock(client, company, o.items);
    const created = await client.query<Receipt>(
      `INSERT INTO retail_online_orders(company_id,request_id,request_hash,customer_name,phone,area,fulfillment,address,notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,expires_at,status`,
      [company, o.requestId, hash, o.name, o.phone, o.area, o.fulfillment, o.address, o.notes]
    );
    const receipt = created.rows[0];
    await allocate(client, company, receipt.id, o.items, locked);
    await enqueueOrderNotification(client, company, receipt.id);
    return receipt;
  });
}

// The staff route must authorize the actor before calling this service.
export async function decideOnlineOrder(
  pool: Pool,
  company: number,
  order: string,
  actor: string,
  decision: "approved" | "rejected" | "cancelled",
  reason?: string
) {
  z.enum(["approved", "rejected", "cancelled"]).parse(decision);
  return onlineOrderTransaction(pool, async (client) => {
    const key = [company, order];
    const prior = await client.query<Receipt>(
      "SELECT id,status,expires_at FROM retail_online_orders WHERE company_id=$1 AND id=$2 FOR UPDATE",
      key
    );
    if (prior.rows[0]?.status === decision) return prior.rows[0];
    // Serialize approval with inventory writers and checkout allocation. In
    // particular, a stock issue after the deadline must not race an uncommitted
    // approval that would turn the expired hold into an indefinite one.
    if (decision === "approved" && prior.rows[0]?.status === "pending") {
      await client.query(
        `SELECT i.id FROM retail_online_allocations a JOIN retail_variant_inventory i
          ON i.company_id=a.company_id AND i.variant_id=a.variant_id AND i.location_id=a.location_id
          WHERE a.company_id=$1 AND a.order_id=$2 ORDER BY i.variant_id,i.location_id FOR UPDATE OF i`,
        key
      );
    }
    const result = await client.query<Receipt>(
      `UPDATE retail_online_orders SET status=$3,decided_by=$4,decided_at=statement_timestamp()
       WHERE company_id=$1 AND id=$2 AND ((status='pending' AND expires_at>statement_timestamp())
         OR (status='approved' AND $3='cancelled')) RETURNING id,status,expires_at`,
      [...key, decision, actor]
    );
    if (!result.rowCount) throw new Error("Order unavailable or expired");
    await client.query(
      "INSERT INTO retail_online_order_decisions(company_id,order_id,actor_id,previous_status,decision,reason) VALUES ($1,$2,$3,$4,$5,$6)",
      [company, order, actor, prior.rows[0].status, decision, reason ?? null]
    );
    return result.rows[0];
  });
}

export async function expireOnlineOrders(pool: Pool) {
  const result = await pool.query(`WITH due AS (
    SELECT company_id,id FROM retail_online_orders WHERE status='pending' AND expires_at<=statement_timestamp()
    ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED
  ) UPDATE retail_online_orders o SET status='expired',decided_at=statement_timestamp()
    FROM due WHERE o.company_id=due.company_id AND o.id=due.id`);
  return result.rowCount;
}
