import { credits, totals } from "./charges";
import type { PoolClient } from "pg";
import type { DbTransaction } from "../../db";
import { adjustInventory } from "../../inventoryHelper";
import { inventoryUnitCost } from "../../lib/inventoryMath";
import { toMoney } from "../../lib/money";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import {
  assertNoInventoryCutoverTx,
  assertNoBaleMirrorMovementTx,
} from "../accounting/perpetualInventory/cutoverRefusal";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { itemKey, quote } from "../../../shared/salesTransferDraft";
import { DraftError, inventoryRows, type DraftScope } from "./draftCatalog";
import type { ConfirmationCommand, TransferLink } from "./orderHistory.mjs";

const adapter = createDatabaseStockMovementAdapter();

async function soldStockAccount(client: PoolClient, source: number) {
  await client.query(
    `INSERT INTO ledger_accounts(company_id,code,name,account_type,sub_type)
    VALUES ($1,'SOLD_STOCK','Sold Stock','Expense','Direct Expense')
    ON CONFLICT DO NOTHING`,
    [source],
  );
  const { rows } = await client.query<{ id: number }>(
    `SELECT a.id FROM ledger_accounts a
    WHERE a.company_id=$1 AND a.code='SOLD_STOCK' AND a.name='Sold Stock'
      AND a.active AND a.deleted_at IS NULL AND NOT coalesce(a.is_hidden,false)
      AND ((a.account_type='Expense' AND a.sub_type='Direct Expense') OR a.account_type='Direct Expense')
      AND NOT EXISTS (SELECT FROM ledger_accounts child WHERE child.parent_id=a.id AND child.deleted_at IS NULL)
    FOR UPDATE OF a`,
    [source],
  );
  if (rows.length !== 1) throw new DraftError("Sold Stock must be a unique active Direct Expense leaf.");
  return rows[0].id;
}

async function lockStock(client: PoolClient, scope: DraftScope, cmd: ConfirmationCommand) {
  const locations = [...new Set(cmd.lines.map((l) => l.location_id))];
  if (scope.locationId !== null && locations.some((id) => id !== scope.locationId))
    throw new DraftError("This order includes an unauthorized location.");
  // Lock in the same location/item order for every order. The caller uses serializable isolation.
  await client.query(
    `SELECT i.id FROM inventory i
    JOIN locations l ON l.id=i.location_id AND l.company_id=i.company_id
    JOIN stock_items s ON s.id=i.stock_item_id AND s.company_id=i.company_id
    WHERE i.company_id=$1 AND i.location_id=ANY($2::int[])
    AND ($3::boolean OR (i.location_id,i.stock_item_id) IN (
      SELECT * FROM unnest($4::int[],$5::int[])))
    ORDER BY i.location_id,i.stock_item_id FOR UPDATE OF i FOR SHARE OF l,s`,
    [
      scope.source,
      locations,
      !!cmd.route.entireLocationId,
      cmd.lines.map((l) => l.location_id),
      cmd.lines.map((l) => l.stock_item_id),
    ],
  );
  const rows = await inventoryRows(client, scope, locations);
  const stock = new Map(rows.map((row) => [itemKey(row), row]));
  for (const line of cmd.lines) {
    const key = itemKey({ locationId: line.location_id, itemId: line.stock_item_id });
    const row = stock.get(key);
    const current = row && quote(row, line.quantity);
    if (
      !row ||
      !current ||
      current.rate !== line.average_rate ||
      current.amount !== line.relieved_value ||
      (cmd.route.entireLocationId &&
        (line.location_id !== cmd.route.entireLocationId || row.available !== line.quantity))
    )
      throw new DraftError("Stock or average cost changed. Refresh and save a new draft version.");
    stock.delete(key);
  }
  if (cmd.route.entireLocationId && [...stock.values()].some((r) => toMoney(r.available).gt(0)))
    throw new DraftError("Additional positive stock was found. Reload the entire location.");
}

async function issueLine(
  tx: DbTransaction,
  cmd: ConfirmationCommand,
  line: ConfirmationCommand["lines"][number],
  voucherId: number,
) {
  const companyId = cmd.route.source;
  const qty = toMoney(line.quantity);
  const issued = await adjustInventory(
    tx,
    line.location_id,
    line.stock_item_id,
    qty.negated().toNumber(),
    companyId,
    undefined,
    "sales-transfer",
    voucherId,
  );
  const relieved = toMoney(issued.valueDelta).negated();
  if (issued.created || issued.newQuantity < 0 || !relieved.eq(line.relieved_value))
    throw new DraftError("The actual inventory issue differs from the approved value.");
  const posted = await postStockMovementTx(
    tx,
    {
      companyId,
      stockItemId: line.stock_item_id,
      fromLocationId: line.location_id,
      kind: "issue",
      quantity: line.quantity,
      unitCost: inventoryUnitCost(relieved.div(qty)),
      occurredAt: cmd.effectiveDate + "T12:00:00.000Z",
      source: {
        sourceType: "sales-transfer",
        sourceId: cmd.orderId,
        idempotencyKey: ["sales-transfer", cmd.orderId, cmd.expectedVersion, line.location_id, line.stock_item_id].join(
          ":",
        ),
      },
      actor: { userId: cmd.actorId, reason: cmd.reason },
      // Historical opening balances may predate the movement journal. The locked inventory
      // quantity and the actual post-issue balance above both prohibit a shortage.
      allowNegativeStock: true,
    },
    adapter,
  );
  if (posted.idempotent || posted.movements.length !== 1) throw new DraftError("Unexpected duplicate inventory issue.");
  return posted.movements[0].id;
}

// Called only by the confirmation transaction. Never commit the source independently.
export async function postSourceTx(client: PoolClient, tx: DbTransaction, scope: DraftScope, cmd: ConfirmationCommand) {
  const source = await assertTransactionCompanyScope(tx, scope.source);
  if (
    source !== cmd.route.source ||
    cmd.actorId !== scope.userId ||
    cmd.basis !== "periodic" ||
    cmd.route.currency !== "USD" ||
    cmd.charges.some((c) => c.stage !== "source") ||
    !toMoney(cmd.goodsValue).gt(0)
  )
    throw new DraftError("This transfer requires periodic USD inventory and a positive merchandise value.");
  await assertNoInventoryCutoverTx(tx, source, "Sales transfer");
  await assertNoBaleMirrorMovementTx(
    tx,
    source,
    cmd.lines.map((l) => l.stock_item_id),
    "Sales transfer",
  );
  const { rowCount } = await client.query(
    `SELECT s.id FROM suppliers s JOIN companies c ON c.id=s.company_id
    WHERE s.company_id=$1 AND s.id=$2 AND s.active AND s.deleted_at IS NULL
      AND c.active AND c.company_type='erp' AND c.base_currency='USD' FOR SHARE OF s,c`,
    [source, cmd.supplierId],
  );
  if (rowCount !== 1) throw new DraftError("The source company or supplier is unavailable.");
  await lockStock(client, scope, cmd);
  const account = await soldStockAccount(client, source);
  const narration = "Sales transfer " + cmd.route.number;
  const chargeLines = await credits(client, source, cmd.charges);
  const result = await postErpVoucherTx(tx, {
    companyId: source,
    voucherDate: cmd.effectiveDate,
    voucherType: "Journal",
    description: narration,
    source: { type: "sales-transfer", id: cmd.orderId },
    actor: { userId: cmd.actorId, reason: cmd.reason },
    lines: [
      { supplierId: cmd.supplierId, debit: totals(cmd.goodsValue, cmd.charges).landed, narration },
      { ledgerAccountId: account, credit: cmd.goodsValue, narration },
      ...chargeLines,
    ],
  });
  if (result.replayed) throw new DraftError("Unexpected existing sales transfer voucher.");
  const voucherId = result.voucher.id;
  const links: TransferLink[] = [{ stage: "source", voucher_id: voucherId }];
  for (const line of cmd.lines) links.push({ stage: "source", movement_id: await issueLine(tx, cmd, line, voucherId) });
  return links;
}
