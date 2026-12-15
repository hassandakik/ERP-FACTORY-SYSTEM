import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction, DbTransaction } from "../../db";
import { toMoney } from "../../lib/money";
import { sourceRefuse } from "../accounting/managementSourceRevisions";

export type ContainerLineSource = {
  poId: number;
  poNumber: string;
  supplierId: number;
  voucherId: number | null;
  containerId: number;
  containerNumber: string;
  containerStatus: string;
  offloadDate: string | null;
  rate: string;
  quantity: string;
  nativeRate: string | null;
  stockItemId: number;
  parentCompanyId: number | null;
};
export type ContainerLineOffloadItem = { id: number; quantity: string; valueMoved: string | null };
type PurchaseEntry = {
  supplierId: number | null;
  ledgerAccountId: number | null;
  code: string | null;
  debit: string;
  credit: string;
  currency: string;
};

async function readSource(
  executor: DatabaseOrTransaction,
  companyId: number,
  poLineId: number,
  lock: boolean
): Promise<ContainerLineSource | undefined> {
  const r = await executor.execute<ContainerLineSource>(sql`
 SELECT po.id AS "poId",po.po_number AS "poNumber",po.supplier_id AS "supplierId",po.voucher_id AS "voucherId",
 c.id AS "containerId",c.container_number AS "containerNumber",c.status AS "containerStatus",c.offload_date::text AS "offloadDate",
 l.rate::text AS rate,l.quantity::text AS quantity,l.native_rate::text AS "nativeRate",l.stock_item_id AS "stockItemId",
 co.parent_company_id AS "parentCompanyId"
 FROM po_line_items l JOIN purchase_orders po ON po.id=l.po_id AND po.company_id=${companyId}
 JOIN containers c ON c.id=po.container_id AND c.company_id=${companyId} AND c.deleted_at IS NULL
 JOIN companies co ON co.id=${companyId}
 WHERE l.id=${poLineId} ${lock ? sql`FOR UPDATE OF l,po,c` : sql``}`);
  return r.rows[0];
}

/** Locks the PO line, its PO and container, and refuses anything but an owned,
 * USD-rate line on a container offloaded in the closed period. */
export async function readEligibleContainerLineTx(
  tx: DbTransaction,
  companyId: number,
  poLineId: number,
  through: string
) {
  const s = await readSource(tx, companyId, poLineId, true);
  if (!s) sourceRefuse("Purchase order line not found.");
  if (s.parentCompanyId != null)
    sourceRefuse(
      "Subsidiary purchase orders carry a paired parent voucher; correct them through a reviewed intercompany adjustment."
    );
  if (s.nativeRate != null)
    sourceRefuse(
      "Native-currency purchase lines need their approved historical rate; correct them through the reviewed foreign-currency journal correction."
    );
  if (s.containerStatus !== "OFFLOADED" || !s.offloadDate || s.offloadDate > through)
    sourceRefuse("Choose a purchase line whose container was offloaded in the closed period.");
  const linked = await tx.execute(
    sql`SELECT 1 FROM intercompany_trades WHERE physical_container_id=${s.containerId} AND (source_company_id=${companyId} OR destination_company_id=${companyId}) LIMIT 1`
  );
  if (linked.rows.length)
    sourceRefuse("Linked-company containers are corrected on both sides through the intercompany cost revision.");
  return s;
}

/** Locks the container's single active offload and the line's received item. */
export async function readSingleOffloadItemTx(tx: DbTransaction, companyId: number, s: ContainerLineSource) {
  const offloads = (
    await tx.execute(
      sql`SELECT id,optional FROM container_offloads WHERE container_id=${s.containerId} ORDER BY id FOR UPDATE`
    )
  ).rows as { id: number; optional: boolean }[];
  if (offloads.length !== 1 || offloads[0].optional)
    sourceRefuse("Exactly one active offload is required; restore or review suspended offloads first.");
  const offloadId = offloads[0].id;
  const sameItem =
    await tx.execute(sql`SELECT count(*)::int AS n FROM po_line_items l JOIN purchase_orders po ON po.id=l.po_id
 WHERE po.container_id=${s.containerId} AND po.company_id=${companyId} AND l.stock_item_id=${s.stockItemId}`);
  if (Number(sameItem.rows[0]?.n) !== 1)
    sourceRefuse("Several purchase lines share this product; a reviewed allocation is required.");
  const [item] = (
    await tx.execute(sql`SELECT id,quantity::text AS quantity,value_moved::text AS "valueMoved" FROM container_offload_items
 WHERE offload_id=${offloadId} AND stock_item_id=${s.stockItemId} FOR UPDATE`)
  ).rows as ContainerLineOffloadItem[];
  if (!item || item.valueMoved == null || !toMoney(item.quantity).eq(s.quantity))
    sourceRefuse("Received quantity differs from the ordered quantity; a reviewed shortage allocation is required.");
  return { offloadId, item };
}

async function readClosedPurchaseVoucherTx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number | null,
  through: string
) {
  if (!voucherId) sourceRefuse("The purchase order has no original voucher.");
  const voucher = (
    await tx.execute(sql`SELECT v.id,v.currency,v.deleted_at IS NOT NULL AS deleted,v.optional,COALESCE(v.effective_date,v.voucher_date)::text AS date,
 EXISTS(SELECT 1 FROM vouchers x WHERE x.company_id=v.company_id AND x.reversal_of_voucher_id=v.id AND x.deleted_at IS NULL) AS reversed
 FROM vouchers v WHERE v.id=${voucherId} AND v.company_id=${companyId} FOR UPDATE`)
  ).rows[0] as { currency: string; deleted: boolean; optional: boolean; date: string; reversed: boolean } | undefined;
  if (
    !voucher ||
    voucher.deleted ||
    voucher.optional ||
    voucher.reversed ||
    voucher.currency !== "USD" ||
    voucher.date > through
  )
    sourceRefuse("An unreversed closed-period USD purchase voucher is required.");
  return voucherId;
}

function purchasesAccountOf(entries: PurchaseEntry[], supplierId: number) {
  const supplierCredits = entries.filter((e) => e.supplierId === supplierId && toMoney(e.credit).gt(0));
  const purchaseDebits = entries.filter((e) => toMoney(e.debit).gt(0));
  if (
    supplierCredits.length !== 1 ||
    !purchaseDebits.length ||
    purchaseDebits.some((e) => e.code !== "PURCHASES" || e.supplierId != null) ||
    entries.some((e) => e.currency !== "USD") ||
    new Set(purchaseDebits.map((e) => e.ledgerAccountId)).size !== 1
  )
    sourceRefuse("The original purchase voucher is not a verified Purchases and supplier pair.");
  const purchasesAccountId = purchaseDebits[0].ledgerAccountId;
  if (purchasesAccountId == null)
    sourceRefuse("The original purchase voucher is not a verified Purchases and supplier pair.");
  return purchasesAccountId;
}

/** The original purchase voucher must be a verified Purchases debit and supplier
 * credit; returns its voucher id and Purchases account. */
export async function verifyOriginalPurchaseVoucherTx(
  tx: DbTransaction,
  companyId: number,
  s: ContainerLineSource,
  through: string
) {
  const voucherId = await readClosedPurchaseVoucherTx(tx, companyId, s.voucherId, through);
  const entries = (
    await tx.execute(sql`SELECT e.supplier_id AS "supplierId",e.ledger_account_id AS "ledgerAccountId",a.code,
 COALESCE(e.base_debit_amount,e.debit_amount)::text AS debit,COALESCE(e.base_credit_amount,e.credit_amount)::text AS credit,COALESCE(e.transaction_currency,'USD') AS currency
 FROM voucher_entries e LEFT JOIN ledger_accounts a ON a.id=e.ledger_account_id WHERE e.voucher_id=${voucherId} AND e.company_id=${companyId}`)
  ).rows as PurchaseEntry[];
  return { voucherId, purchasesAccountId: purchasesAccountOf(entries, s.supplierId) };
}
