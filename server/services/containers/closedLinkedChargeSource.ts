import { sql } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../db";
import { sumMoney, toMoney } from "../../lib/money";
import { companyClosedThroughTx } from "../accounting/voucherCorrection";
import { sourceRefuse } from "../accounting/managementSourceRevisions";
import { linkedReceiptEffectiveSql } from "../intercompany/linkedReceiptEffectiveSql";

type Charge = { id: number; number: string; amount: string; kind: string; position: number };
type Receipt = {
  containerId: number;
  containerNumber: string;
  tradeId: number;
  date: string;
  basis: string;
  state: string;
  version: number;
  localVoucherId: number | null;
  localTotal: string;
  landedCost: string;
  eligible: boolean;
};
const categories: Record<string, { prefix: string; expenseCode: string }> = {
  duties: { prefix: "DUTY", expenseCode: "DUTIES" },
  transport: { prefix: "TRANS", expenseCode: "TRANSPORT" },
  additional: { prefix: "CHG", expenseCode: "ADDITIONAL_CHARGES" },
};

/** Only uniquely mapped, originally posted destination-side periodic charges.
 * Never mutate a PO, receipt or original payment or infer a charge by narration.
 * GIT, reversed, suspended, re-dated and multiple receipts need separate plans.
 */
async function readReceipt(executor: DatabaseOrTransaction, companyId: number, receiptId: number, lock: boolean) {
  const result = await executor.execute(sql`
 SELECT c.id AS "containerId",c.container_number AS "containerNumber",t.id AS "tradeId",
 r.posting_date::text AS date,r.accounting_basis AS basis,effective.state,effective.version,
 r.local_charge_voucher_id AS "localVoucherId",r.local_charge_total::text AS "localTotal",r.landed_cost::text AS "landedCost",
 ((SELECT count(*) FROM intercompany_destination_receipts rr WHERE rr.trade_id=t.id)=1
 AND NOT EXISTS (SELECT 1 FROM container_offloads o WHERE o.container_id=c.id)
 AND NOT EXISTS (SELECT 1 FROM intercompany_audit_events rev WHERE rev.event_type='intercompany-linked-receipt-reversed' AND rev.event_key='ic-linked-receipt-reversed:'||r.id)
 AND NOT EXISTS (SELECT 1 FROM intercompany_audit_events a WHERE a.relationship_id=r.relationship_id AND a.source_company_id=t.source_company_id AND a.event_type='intercompany-linked-receipt-lifecycle' AND a.payload->>'receiptId'=r.id::text)
 ) AS eligible
 FROM intercompany_destination_receipts r JOIN intercompany_trades t ON t.id=r.trade_id AND t.relationship_id=r.relationship_id AND t.destination_company_id=r.destination_company_id AND t.state='active'
 JOIN containers c ON c.id=t.physical_container_id AND c.company_id=t.source_company_id AND c.deleted_at IS NULL
 CROSS JOIN LATERAL (${sql.raw(linkedReceiptEffectiveSql)}) effective
 WHERE r.id=${receiptId} AND r.destination_company_id=${companyId}
 ${lock ? sql`FOR UPDATE OF t,r` : sql``}`);
  return result.rows[0] as unknown as Receipt | undefined;
}
function eligible(r: Receipt | undefined, through: string | null): r is Receipt {
  return (
    !!r &&
    !!through &&
    r.date <= through &&
    r.basis === "historical-periodic" &&
    r.state === "active" &&
    Number(r.version) === 1 &&
    r.eligible
  );
}
async function readCharges(executor: DatabaseOrTransaction, companyId: number, r: Receipt, through: string) {
  const result = await executor.execute(sql`
 SELECT v.id,v.voucher_number AS number,v.total_amount::text AS amount,m.kind,m.position
 FROM intercompany_receipt_local_charge_vouchers m
 JOIN vouchers v ON v.id=m.voucher_id AND v.company_id=m.destination_company_id
 WHERE m.trade_id=${r.tradeId} AND m.destination_company_id=${companyId}
 AND v.source_module='INTERCOMPANY_CONTAINER' AND v.voucher_type='Payment' AND v.currency='USD'
 AND NOT v.optional AND v.deleted_at IS NULL AND v.reversal_of_voucher_id IS NULL
 AND NOT EXISTS(SELECT 1 FROM vouchers x WHERE x.company_id=v.company_id AND x.reversal_of_voucher_id=v.id AND x.deleted_at IS NULL)
 AND COALESCE(v.effective_date,v.voucher_date)<=${through}::date AND v.total_amount=m.amount
 ORDER BY m.position`);
  const rows = result.rows as unknown as Charge[];
  if (
    !rows.length ||
    rows[0].id !== r.localVoucherId ||
    rows.some((c, i) => c.position !== i || !categories[c.kind] || !toMoney(c.amount).gt(0)) ||
    !sumMoney(rows.map((c) => c.amount)).eq(r.localTotal)
  )
    return [];
  return rows;
}
export async function readLinkedChargeSource(
  executor: DatabaseOrTransaction,
  companyId: number,
  source: { receiptId: number; voucherId: number; through: string; lock: boolean }
) {
  const { receiptId, voucherId, through, lock } = source;
  const r = await readReceipt(executor, companyId, receiptId, lock);
  if (!eligible(r, through))
    sourceRefuse("Only a single active closed periodic linked receipt with unchanged lifecycle is supported.");
  const charge = (await readCharges(executor, companyId, r, through)).find((c) => c.id === voucherId);
  if (!charge) sourceRefuse("Exact original linked charge payment mapping is unavailable.");
  const result = await executor.execute(sql`
 SELECT i.stock_item_id AS "stockItemId",i.quantity::text AS quantity,i.value_moved::text AS "valueMoved"
 FROM intercompany_destination_receipt_items i JOIN stock_items s ON s.id=i.stock_item_id AND s.company_id=${companyId}
 WHERE i.receipt_id=${receiptId} ORDER BY i.stock_item_id`);
  const items = result.rows as unknown as { stockItemId: number; quantity: string; valueMoved: string | null }[];
  if (
    !items.length ||
    items.some((i) => i.valueMoved == null || !toMoney(i.quantity).gt(0)) ||
    !sumMoney(items.map((i) => i.valueMoved)).eq(toMoney(r.landedCost).plus(r.localTotal))
  )
    sourceRefuse("Original linked receipt stock value does not match its confirmed cost.");
  return { ...r, items, amount: charge.amount, ...categories[charge.kind] };
}
export async function readLinkedChargeOptions(
  companyId: number,
  receiptId: number,
  history: { sourceId: number; revision: number; payload: { after: string } }[]
) {
  const through = await companyClosedThroughTx(db, companyId);
  const r = await readReceipt(db, companyId, receiptId, false);
  if (!through || !eligible(r, through)) return null;
  const charges = (await readCharges(db, companyId, r, through)).map((c) => {
    const last = history.filter((h) => h.sourceId === c.id).at(-1);
    return { ...c, amount: last?.payload.after ?? c.amount, revision: last?.revision ?? 0 };
  });
  if (!charges.length) return null;
  const stock = await db.execute(sql`
 SELECT oi.stock_item_id AS "stockItemId",si.code,si.name,oi.quantity::text AS received,l.id AS "locationId",l.name AS "locationName",i.quantity::text AS available
 FROM intercompany_destination_receipt_items oi JOIN stock_items si ON si.id=oi.stock_item_id AND si.company_id=${companyId}
 LEFT JOIN inventory i ON i.stock_item_id=si.id AND i.company_id=si.company_id AND i.quantity>0
 LEFT JOIN locations l ON l.id=i.location_id AND l.company_id=${companyId} AND l.deleted_at IS NULL
 WHERE oi.receipt_id=${receiptId} ORDER BY si.code,l.id`);
  return { charges, stock: stock.rows, history };
}
