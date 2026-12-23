import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { insertStockItemSchema, stockItems, stockGroups } from "@shared/schema";
import { createStockItem, deleteStockItem } from "../../storage/inventory/stockItemStorage";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { masterActor } from "./businessDelegation";
import { enforceCustomPartyDeletion } from "../security/customPartyDeletion";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent } from "../audit";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
const id = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const text = (maxLength: number) => ({ type: "string", minLength: 1, maxLength }) as const;
const item = closedObject({ stockGroupId: id, name: text(150), code: text(50), uom: text(25) });
export const stockSchemas = {
  create: item,
  import: closedObject({ items: { type: "array", items: item, minItems: 1, maxItems: 500 } }),
  delete: closedObject({ stockItemId: id }),
};
function reject(): never {
  throw new SecurityFault("approval_conflict");
}
async function authorizeStock(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof stockSchemas,
  input: Json
) {
  if (isPhase9LanPrimary()) reject();
  const tx = connectorTransaction(db),
    actor = await masterActor(tx, companyId, userId, { resource: "erp.stock", action: action, body: input });
  return { db, companyId, action, input, tx, actor };
}
async function removeStockItem({ db, companyId, input, tx, actor }: Awaited<ReturnType<typeof authorizeStock>>) {
  const { stockItemId } = input as { stockItemId: number };
  const scope = and(eq(stockItems.companyId, companyId), eq(stockItems.id, stockItemId));
  const [row] = await tx.select().from(stockItems).where(scope).for("update");
  if (!row || row.deletedAt || !row.active || Number(row.openingQty) !== 0 || Number(row.openingValue) !== 0) reject();
  await enforceCustomPartyDeletion(tx, {
    companyId,
    userId: actor.userId,
    delegated: !hasRolePermission(actor.role, "company.admin"),
    kind: "stockItem",
    id: stockItemId,
  });
  const used = await db.query(
    "select 1 from inventory where stock_item_id=$1 union all select 1 from canonical_stock_movements where stock_item_id=$1 union all select 1 from stock_item_code_aliases where stock_item_id=$1 limit 1",
    [stockItemId]
  );
  if (used.rowCount) reject();
  const summary = { name: row.name, code: row.code, uom: row.uom };
  async function apply() {
    await deleteStockItem(stockItemId, tx);
    const [saved] = await tx.select().from(stockItems).where(scope);
    if (!saved?.deletedAt) reject();
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "delete",
        tableName: "stock_items",
        recordId: row.id,
        recordIdentifier: row.name,
        changes: {
          code: { old: row.code },
          name: { old: row.name },
          uom: { old: row.uom },
          sellingPrice: { old: row.sellingPrice },
        },
      },
      tx
    );
    return "stock-delete-" + companyId + "-" + row.id;
  }
  return { summary, revision: JSON.stringify(row), apply };
}
async function loadStockGroups({
  companyId,
  action,
  input,
  tx,
  db,
  actor,
}: Awaited<ReturnType<typeof authorizeStock>>) {
  const records =
    action === "import" ? (input as { items: Record<string, Json>[] }).items : [input as Record<string, Json>];
  const items = records.map((r) => insertStockItemSchema.parse({ ...r, companyId }));
  const codes = items.map((r) => r.code);
  if (
    new Set(codes).size !== items.length ||
    items.some((i) => !i.stockGroupId || [i.name, i.code, i.uom].some((s) => s.trim() !== s))
  )
    reject();
  const ids = [...new Set(items.map((i) => Number(i.stockGroupId)))];
  const groups = await tx
    .select({ id: stockGroups.id, name: stockGroups.name })
    .from(stockGroups)
    .where(
      and(
        eq(stockGroups.companyId, companyId),
        inArray(stockGroups.id, ids),
        eq(stockGroups.active, true),
        isNull(stockGroups.deletedAt)
      )
    )
    .orderBy(stockGroups.id)
    .for("share");
  if (groups.length !== ids.length) reject();
  return { db, companyId, action, tx, actor, items, codes, groups };
}
export async function stockPlan(
  db: PoolClient,
  userId: string,
  companyId: number,
  action: keyof typeof stockSchemas,
  input: Json
) {
  const stockState = await authorizeStock(db, userId, companyId, action, input);
  if (action === "delete") return removeStockItem(stockState);
  const stockGroupsState = await loadStockGroups(stockState);
  const { tx, actor, items, codes, groups } = stockGroupsState;
  const existing = await db.query(
    "select 1 from stock_items where company_id=$1 and code=any($2::text[]) union all select 1 from stock_item_code_aliases where company_id=$1 and alias_code=any($2::text[]) limit 1",
    [companyId, codes]
  );
  if (existing.rowCount) reject();
  async function apply() {
    const saved = [];
    for (const data of items) {
      const row = await createStockItem(data, tx);
      if (
        row.companyId !== companyId ||
        row.code !== data.code ||
        row.stockGroupId !== data.stockGroupId ||
        Number(row.openingQty) !== 0
      )
        reject();
      await writeAuditEvent(
        {
          ...actor,
          companyId,
          action: "create",
          tableName: "stock_items",
          recordId: row.id,
          recordIdentifier: row.name,
          changes: {
            name: { new: row.name },
            code: { new: row.code },
            uom: { new: row.uom },
            openingQty: { new: row.openingQty },
          },
        },
        tx
      );
      saved.push(row.id);
    }
    return "stock-" + action + "-" + companyId + "-" + saved[0] + "-" + saved.length;
  }
  return { summary: { groups, count: items.length, openingQty: 0 }, revision: JSON.stringify(items), apply };
}
