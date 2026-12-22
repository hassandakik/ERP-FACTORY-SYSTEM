import type { PoolClient } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq, inArray } from "drizzle-orm";
import * as schema from "@shared/schema";
import { hashEvidence } from "../../edge/edgeSyncStageProtocol.mjs";
import { Phase9EventConflict } from "../../edge/cloudEventStore.mjs";
import { PHASE9_RECEIVING_KIND } from "../../edge/receivingEnvelope.mjs";
import type { Phase9ReceivingEvent } from "../../edge/receivingApply";
import { BrowserSyncRefusal, type PreparedOperation } from "./browserSyncApplyTypes";
import { toMoney } from "../../lib/money";

type Container = typeof schema.containers.$inferSelect;
type Line = typeof schema.poLineItems.$inferSelect;
type PO = typeof schema.purchaseOrders.$inferSelect & { items: readonly Line[] };
type Charge = typeof schema.containerCharges.$inferSelect;

const cloudId = (id: number) => Number.isSafeInteger(id) && id > 0 && id < 1_000_000_000;
const byId = <T extends { id: number }>(rows: readonly T[]) => [...rows].sort((a, b) => a.id - b.id);
const amount = (value: string | null) => (value === null ? null : toMoney(value).toFixed());

/** A digest of exactly the business data shown on the ordinary container
 * detail and later read under the receiving lock. Not an authorization token. */
export function browserReceivingFingerprint(
  companyId: number,
  c: Container,
  pos: readonly PO[],
  charges: readonly Charge[]
): string | null {
  if (
    !cloudId(c.id) ||
    c.companyId !== companyId ||
    c.status !== "OTW" ||
    !pos.length ||
    pos.length > 500 ||
    pos.some(
      (po) =>
        !cloudId(po.id) ||
        po.companyId !== companyId ||
        po.containerId !== c.id ||
        po.currency !== "USD" ||
        (po.freightPaidBy ?? "supplier") !== "supplier" ||
        !po.items.length ||
        po.items.some(
          (line) =>
            !cloudId(line.stockItemId) ||
            line.poId !== po.id ||
            !toMoney(line.quantity).gt(0) ||
            toMoney(line.rate).lt(0) ||
            toMoney(line.lineTotal).lt(0)
        )
    ) ||
    pos.reduce((sum, po) => sum + po.items.length, 0) > 10000
  )
    return null;
  return hashEvidence({
    version: "browser-receiving-v1",
    companyId,
    container: [
      c.id,
      c.containerNumber,
      c.supplierId,
      c.status,
      c.importDate,
      c.offloadDate,
      amount(c.itemsTotal),
      amount(c.chargesTotal),
      amount(c.grandTotal),
    ],
    orders: byId(pos).map((po) => ({
      header: [
        po.id,
        po.poNumber,
        po.supplierId,
        po.voucherId,
        po.status,
        po.currency,
        po.freightPaidBy,
        po.freightOwnAccountId,
        po.freightParentAccountId,
        amount(po.historicalExchangeRate),
        po.historicalRateDate,
        amount(po.itemsTotal),
        amount(po.freight),
        amount(po.surcharge),
        amount(po.fumigation),
        amount(po.documentCharges),
        amount(po.discount),
        amount(po.otherCharges),
      ],
      lines: byId(po.items).map((line) => [
        line.id,
        line.stockItemId,
        amount(line.quantity),
        amount(line.rate),
        amount(line.lineTotal),
      ]),
    })),
    charges: byId(charges).map((charge) => [
      charge.id,
      charge.chargeType,
      amount(charge.amount),
      charge.ledgerAccountId,
    ]),
  });
}

const held = (reason: string) => new Phase9EventConflict("PHASE9_BROWSER_RECEIVING_REVIEW_REQUIRED", { reason });

export async function assertBrowserReceivingSnapshot(client: PoolClient, event: Phase9ReceivingEvent): Promise<void> {
  const p = event.payload;
  const matchesModeCreateOffloadAgent = () => p.mode !== "create" ||
    p.offload.agentChargeLines.length ||
    p.offload.inventoryCostCorrections.length ||
    Number(p.offload.officeCharges) !== 0 ||
    Number(p.offload.transferCharges) !== 0;
  if (matchesModeCreateOffloadAgent())
    throw held("unsupported_receipt");
  // Same two-key advisory lock as the normal live preflight. Do not wait
  // behind a live request whose own transaction needs the same PO rows.
  const lock = await client.query("SELECT pg_try_advisory_xact_lock($1::int,$2::int) AS locked", [
    event.companyId,
    p.containerId,
  ]);
  if (lock.rows[0]?.locked !== true) throw new BrowserSyncRefusal("OFFLINE_BROWSER_RECEIVING_BUSY", 503);
  const tx = drizzle(client, { schema });
  const [container] = await tx
    .select()
    .from(schema.containers)
    .where(and(eq(schema.containers.id, p.containerId), eq(schema.containers.companyId, event.companyId)))
    .for("update");
  if (!container || container.status !== "OTW") throw held("container_changed");
  const existing = await client.query("SELECT id FROM container_offloads WHERE container_id=$1 LIMIT 1", [
    p.containerId,
  ]);
  if (existing.rows.length) throw held("already_received");
  const tradeTable = await client.query("SELECT to_regclass('public.intercompany_trades') IS NOT NULL AS present");
  if (tradeTable.rows[0]?.present) {
    const linked = await client.query(
      "SELECT id FROM intercompany_trades WHERE physical_container_id=$1 AND state='active' LIMIT 1",
      [p.containerId]
    );
    if (linked.rows.length) throw held("linked_receipt");
  }
  const location = await client.query(
    "SELECT id FROM locations WHERE id=$1 AND company_id=$2 AND deleted_at IS NULL FOR SHARE",
    [p.locationId, event.companyId]
  );
  if (location.rows.length !== 1) throw held("location_changed");
  const pos = await tx
    .select()
    .from(schema.purchaseOrders)
    .where(
      and(eq(schema.purchaseOrders.containerId, p.containerId), eq(schema.purchaseOrders.companyId, event.companyId))
    )
    .for("update");
  if (!pos.length) throw held("purchase_order_missing");
  const lines = await tx
    .select()
    .from(schema.poLineItems)
    .where(
      inArray(
        schema.poLineItems.poId,
        pos.map((po) => po.id)
      )
    )
    .for("update");
  const charges = await tx
    .select()
    .from(schema.containerCharges)
    .where(eq(schema.containerCharges.containerId, p.containerId))
    .for("update");
  const fingerprint = browserReceivingFingerprint(
    event.companyId,
    container,
    pos.map((po) => ({ ...po, items: lines.filter((line) => line.poId === po.id) })),
    charges
  );
  if (!fingerprint || fingerprint !== p.lineDigest) throw held("purchase_or_cost_changed");
  const stockIds = [...new Set(lines.map((line) => line.stockItemId))];
  const stock = await client.query(
    "SELECT id FROM stock_items WHERE company_id=$1 AND id=ANY($2::int[]) AND active=true AND deleted_at IS NULL ORDER BY id FOR SHARE",
    [event.companyId, stockIds]
  );
  if (stock.rows.length !== stockIds.length) throw held("stock_item_changed");
  const accounts = [
    ...new Set(
      [
        p.offload.dutiesAccountId,
        p.offload.transportAccountId,
        ...p.offload.additionalCharges.map((line) => line.ledgerAccountId),
      ].filter((id): id is number => id !== null)
    ),
  ];
  const allowed = await client.query(
    `SELECT id FROM ledger_accounts WHERE company_id=$1 AND id=ANY($2::int[])
       AND active=true AND deleted_at IS NULL AND is_hidden=false
       AND account_type IN ('Cash','Bank','Loans','Duty Agent','Transporter Agent','Accounts Payable','Liability')
       AND (sub_type IS NULL OR sub_type IN ('','Cash','Bank')) ORDER BY id FOR SHARE`,
    [event.companyId, accounts]
  );
  if (allowed.rows.length !== accounts.length) throw held("charge_account_changed");
}

type ReceivingEvidence = Pick<Phase9ReceivingEvent["payload"], "containerId" | "locationId" | "offloadDate"> & {
  offload: { duties: string; transportFees: string; additionalCharges: Array<{ amount: string }> };
};

function hasReceivingEvidence(payload: Record<string, unknown>): payload is ReceivingEvidence {
  const { containerId, locationId, offloadDate, offload } = payload;
  if (!Number.isSafeInteger(containerId) || !Number.isSafeInteger(locationId) || typeof offloadDate !== "string")
    return false;
  return hasOffloadAmounts(offload);
}

function hasOffloadAmounts(value: unknown): value is ReceivingEvidence["offload"] {
  if (!value || typeof value !== "object") return false;
  return (
    "duties" in value &&
    typeof value.duties === "string" &&
    "transportFees" in value &&
    typeof value.transportFees === "string" &&
    "additionalCharges" in value &&
    Array.isArray(value.additionalCharges) &&
    value.additionalCharges.every(
      (line: unknown) => !!line && typeof line === "object" && "amount" in line && typeof line.amount === "string"
    )
  );
}

/** Verify the exact destination, date, manual landed charges and received
 * quantities before the caller commits the immutable receipt. */
export async function verifyBrowserReceiving(client: PoolClient, event: PreparedOperation["event"], cloudRef: number) {
  if (event.kind !== PHASE9_RECEIVING_KIND) return;
  const p = event.payload;
  if (!hasReceivingEvidence(p)) throw new BrowserSyncRefusal("OFFLINE_BROWSER_RECEIVING_RECEIPT_MISMATCH", 500);
  const result = await client.query(
    `WITH expected AS (
       SELECT l.stock_item_id, SUM(l.quantity) AS qty FROM po_line_items l
        JOIN purchase_orders po ON po.id=l.po_id WHERE po.company_id=$1 AND po.container_id=$2 GROUP BY l.stock_item_id
     ), actual AS (
       SELECT stock_item_id,SUM(quantity) AS qty FROM container_offload_items WHERE offload_id=$3 GROUP BY stock_item_id
     )
     SELECT 1 FROM container_offloads o JOIN containers c ON c.id=o.container_id
      WHERE o.id=$3 AND c.company_id=$1 AND c.id=$2 AND c.status='OFFLOADED' AND o.location_id=$4
       AND c.offload_date=$5::date AND o.duties=$6::numeric AND o.transport_fees=$7::numeric
       AND o.total_charges=COALESCE(c.charges_total,0)+$6::numeric+$7::numeric+$8::numeric
       AND o.total_bales=(SELECT SUM(qty) FROM expected)
       AND NOT EXISTS (SELECT * FROM expected EXCEPT SELECT * FROM actual)
       AND NOT EXISTS (SELECT * FROM actual EXCEPT SELECT * FROM expected)`,
    [
      event.companyId,
      p.containerId,
      cloudRef,
      p.locationId,
      p.offloadDate,
      p.offload.duties,
      p.offload.transportFees,
      p.offload.additionalCharges.reduce((sum, line) => sum.plus(line.amount), toMoney(0)).toFixed(),
    ]
  );
  if (result.rows.length !== 1) throw new BrowserSyncRefusal("OFFLINE_BROWSER_RECEIVING_RECEIPT_MISMATCH", 500);
}
