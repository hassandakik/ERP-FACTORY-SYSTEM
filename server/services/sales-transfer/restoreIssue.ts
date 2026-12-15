import type { PoolClient } from "pg";
import type { DbTransaction } from "../../db";
import { reverseInventoryByExactValue } from "../../inventoryHelper";
import { toMoney } from "../../lib/money";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import {
  assertNoInventoryCutoverTx,
  assertNoBaleMirrorMovementTx,
} from "../accounting/perpetualInventory/cutoverRefusal";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { DraftError } from "./draftCatalog";
import type { ReverseCommand, ReversalLink } from "./orderHistory.mjs";
import { totals } from "./charges";

export async function restoreIssue(client: PoolClient, tx: DbTransaction, c: ReverseCommand): Promise<ReversalLink[]> {
  const companyId = c.route.source;
  await assertTransactionCompanyScope(tx, companyId);
  await assertNoInventoryCutoverTx(tx, companyId, "Reverse transfer");
  await assertNoBaleMirrorMovementTx(
    tx,
    companyId,
    c.lines.map((l) => l.stock_item_id),
    "Reverse transfer",
  );
  const charges = c.charges.filter((x) => x.stage === "source");
  const amount = totals(c.goodsValue, charges).landed;
  const {
    rows: [original],
  } = await client.query<{ account: number }>(
    `SELECT a.id AS account FROM sales_transfer_links l
 JOIN vouchers v ON v.id=l.voucher_id JOIN voucher_entries e ON e.voucher_id=v.id
 JOIN ledger_accounts a ON a.id=e.ledger_account_id AND a.company_id=v.company_id
 WHERE l.order_id=$1 AND l.stage='source' AND v.company_id=$2 AND v.deleted_at IS NULL AND NOT v.optional
 AND v.total_amount=$3 AND e.credit_amount=$4 AND a.code='SOLD_STOCK'
 AND NOT EXISTS(SELECT FROM vouchers x WHERE x.reversal_of_voucher_id=v.id)
 AND EXISTS(SELECT FROM voucher_entries b WHERE b.voucher_id=v.id AND b.supplier_id=$5 AND b.debit_amount=$3)
 FOR SHARE OF v,e`,
    [c.orderId, companyId, amount, c.goodsValue, c.supplierId],
  );
  if (!original) throw new DraftError("Original sales journal changed or was already reversed.");
  const actor = { userId: c.actorId, reason: c.reason };
  const narration = "Reverse " + c.route.number + " · " + c.reason;
  const journal = await postErpVoucherTx(tx, {
    companyId,
    voucherDate: c.effectiveDate,
    voucherType: "Journal",
    description: narration,
    source: { type: "sales-transfer-return", id: c.orderId },
    actor,
    lines: [
      { ledgerAccountId: original.account, debit: c.goodsValue, narration },
      ...charges.map((x) => ({ ledgerAccountId: x.account_id, debit: x.amount, narration: x.narration })),
      { supplierId: c.supplierId, credit: amount, narration },
    ],
  });
  if (journal.replayed) throw new DraftError("Existing return journal requires review.");
  const result: ReversalLink[] = [{ stage: "source", voucher_id: journal.voucher.id }];
  const adapter = createDatabaseStockMovementAdapter();
  for (const l of c.lines) {
    const {
      rows: [m],
    } = await client.query<{ id: string; cost: string }>(
      `SELECT m.id::text,m.unit_cost::text AS cost
 FROM sales_transfer_links a JOIN canonical_stock_movements m ON m.id=a.movement_id
 JOIN inventory i ON i.location_id=m.location_id AND i.stock_item_id=m.stock_item_id AND i.company_id=m.company_id
 WHERE a.order_id=$1 AND a.stage='source' AND m.company_id=$2 AND m.location_id=$3 AND m.stock_item_id=$4
 AND m.movement_kind='issue' AND m.quantity_delta=-$5::numeric AND m.source_id=$1::uuid::text AND i.quantity>=0
 AND NOT EXISTS(SELECT FROM canonical_stock_movements x WHERE x.reversal_of_movement_id=m.id)
 FOR UPDATE OF i`,
      [c.orderId, companyId, l.location_id, l.stock_item_id, l.quantity],
    );
    if (!m || !Number.isSafeInteger(Number(m.id)))
      throw new DraftError("Check original movements and resolve any negative stock before reversal.");
    const restored = await reverseInventoryByExactValue(
      tx,
      l.location_id,
      l.stock_item_id,
      -Number(l.quantity),
      toMoney(l.relieved_value).negated(),
      companyId,
      "sales-transfer-return",
      journal.voucher.id,
    );
    if (!restored || !toMoney(restored.valueDelta).eq(l.relieved_value))
      throw new DraftError("Source inventory row missing.");
    const posted = await postStockMovementTx(
      tx,
      {
        companyId,
        stockItemId: l.stock_item_id,
        toLocationId: l.location_id,
        kind: "reversal",
        reversalOfMovementId: Number(m.id),
        quantity: l.quantity,
        unitCost: m.cost,
        actor,
        occurredAt: c.effectiveDate + "T12:00:00.000Z",
        source: {
          sourceType: "sales-transfer-return",
          sourceId: c.orderId,
          idempotencyKey: "sales-transfer-return:" + m.id,
        },
      },
      adapter,
    );
    if (posted.idempotent || posted.movements.length !== 1) throw new DraftError("Unexpected stock return.");
    result.push({ stage: "source", movement_id: posted.movements[0].id });
  }
  return result;
}
