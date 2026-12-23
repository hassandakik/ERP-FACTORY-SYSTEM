import Decimal from "decimal.js";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { closingInventoryAt } from "../../routes/reports/registerClosingStockCarryForwardRoutes";
import { averageRate } from "../../routes/reports/registerClosingStockSummaryRoutes";
import { assertNoInventoryCutoverTx } from "../accounting/perpetualInventory/cutoverRefusal";
import { openPeriodRevision } from "./accountingMutationSupport";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { logAudit } from "../../routes/helpers/_helpers";

export const closingSchema = closedObject({
  asOfDate: { type: "string", minLength: 10, maxLength: 10 },
  expectedItems: { type: "integer", minimum: 1, maximum: 10000 },
});
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function loadClosingInventory(db: PoolClient, u: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await administrator(tx, companyId, u);
  const { asOfDate, expectedItems } = input as { asOfDate: string; expectedItems: number };
  if (
    !/^\d{4}-\d\d-\d\d$/.test(asOfDate) ||
    !Number.isFinite(Date.parse(asOfDate)) ||
    new Date(asOfDate).toISOString().slice(0, 10) !== asOfDate ||
    asOfDate > (await companyBusinessDate(companyId, tx))
  )
    reject();
  await assertNoInventoryCutoverTx(tx, companyId, "carryforward-closing-stock");
  await openPeriodRevision(tx, companyId, asOfDate);
  const items = (
    await db.query(
      "select id,opening_qty,opening_rate,opening_value from stock_items where company_id=$1 and active and deleted_at is null order by id for update",
      [companyId]
    )
  ).rows;
  if (
    items.length !== expectedItems ||
    (
      await db.query(
        "select 1 from inventory i join locations l on i.location_id=l.id where l.company_id=$1 and i.company_id is distinct from $1 limit 1",
        [companyId]
      )
    ).rowCount
  )
    reject();
  const stock = await closingInventoryAt(tx, companyId, new Date(asOfDate));
  const ids = new Set(items.map((i) => i.id));
  if (!stock.size || [...stock.keys()].some((id) => !ids.has(id))) reject();
  return { db, companyId, tx, actor, asOfDate, expectedItems, items, stock };
}
export async function closingPlan(db: PoolClient, u: string, companyId: number, input: Json) {
  const closingInventoryState = await loadClosingInventory(db, u, companyId, input);
  const { tx, actor, asOfDate, expectedItems, items, stock } = closingInventoryState;
  const changes = items.map((row) => {
    const data = stock.get(row.id);
    const next = {
      qty: data?.quantity.toFixed(3) ?? "0.000",
      rate: data ? averageRate(data).toFixed(2) : "0.00",
      value: data?.totalValue.toFixed(2) ?? "0.00",
    };
    return { id: Number(row.id), prior: row, next };
  });
  if (
    !changes.some(
      ({ prior, next }) =>
        Number(prior.opening_qty) !== Number(next.qty) ||
        Number(prior.opening_rate) !== Number(next.rate) ||
        Number(prior.opening_value) !== Number(next.value)
    )
  )
    reject();
  const summary = {
    asOfDate,
    expectedItems,
    positive: stock.size,
    resetToZero: items.length - stock.size,
    totalValue: [...stock.values()].reduce((sum, x) => sum.plus(x.totalValue), new Decimal(0)).toFixed(2),
  };
  return {
    summary,
    revision: JSON.stringify(changes),
    async apply() {
      for (const { id, prior, next } of changes) {
        if (
          (
            await db.query(
              "update stock_items set opening_qty=$3,opening_rate=$4,opening_value=$5 where company_id=$1 and id=$2 and active and deleted_at is null",
              [companyId, id, next.qty, next.rate, next.value]
            )
          ).rowCount !== 1
        )
          reject();
        await logAudit(
          {
            ...actor,
            companyId,
            action: "update",
            tableName: "stock_items",
            recordId: id,
            recordIdentifier: "Opening stock " + asOfDate,
            changes: {
              openingQty: { old: prior.opening_qty, new: next.qty },
              openingRate: { old: prior.opening_rate, new: next.rate },
              openingValue: { old: prior.opening_value, new: next.value },
            },
          },
          tx
        );
      }
      return "closing-" + companyId + "-" + asOfDate;
    },
  };
}
