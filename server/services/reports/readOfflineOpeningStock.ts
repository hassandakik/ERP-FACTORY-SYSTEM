import { sql } from "drizzle-orm";
import { db } from "../../db";
import { addInventoryValues, toInventoryDecimal } from "../../lib/inventoryMath";

export const OFFLINE_OPENING_STOCK_BASIS = "opening-stock-atomic-v1";
const MAX_ITEMS = 5_000;

type OpeningStockRow = {
  group_id: number;
  group_code: string;
  group_name: string;
  item_id: number;
  item_code: string;
  item_name: string;
  item_uom: string;
  opening_quantity: string;
  closing_quantity: string;
};

export async function readOfflineOpeningStock(companyId: number, locationIds: number[]) {
  if (
    !Number.isSafeInteger(companyId) ||
    companyId <= 0 ||
    locationIds.length === 0 ||
    locationIds.length > 100 ||
    locationIds.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
    new Set(locationIds).size !== locationIds.length
  ) {
    throw new Error("OFFLINE_OPENING_STOCK_SCOPE_INVALID");
  }

  return db.transaction(
    async (tx) => {
      const locations = await tx.execute<{ id: number }>(sql`
        SELECT id FROM locations
        WHERE company_id = ${companyId} AND deleted_at IS NULL
          AND id IN (${sql.join(
            locationIds.map((id) => sql`${id}`),
            sql`, `
          )})
        ORDER BY id
      `);
      if (locations.rows.length !== locationIds.length) {
        throw new Error("OFFLINE_OPENING_STOCK_LOCATION_SCOPE_INVALID");
      }

      const revisionResult = await tx.execute<{ revision: string }>(
        sql`SELECT txid_current_snapshot()::text AS revision`
      );
      const revision = String(revisionResult.rows[0]?.revision ?? "");
      if (!revision) throw new Error("OFFLINE_OPENING_STOCK_REVISION_MISSING");

      const result = await tx.execute<OpeningStockRow>(sql`
        SELECT sg.id AS group_id, sg.code AS group_code, sg.name AS group_name,
               si.id AS item_id, si.code AS item_code, si.name AS item_name, si.uom AS item_uom,
               COALESCE(si.opening_qty, 0)::text AS opening_quantity,
               COALESCE(SUM(inv.quantity), 0)::text AS closing_quantity
        FROM stock_items si
        INNER JOIN stock_groups sg
          ON sg.id = si.stock_group_id AND sg.company_id = ${companyId} AND sg.deleted_at IS NULL
        LEFT JOIN inventory inv
          ON inv.stock_item_id = si.id AND inv.company_id = ${companyId}
         AND inv.location_id IN (${sql.join(
           locationIds.map((id) => sql`${id}`),
           sql`, `
         )})
        WHERE si.company_id = ${companyId} AND si.deleted_at IS NULL
        GROUP BY sg.id, sg.code, sg.name, si.id, si.code, si.name, si.uom, si.opening_qty
        HAVING COALESCE(si.opening_qty, 0) <> 0 OR COALESCE(SUM(inv.quantity), 0) <> 0
        ORDER BY sg.code ASC, sg.id ASC, si.code ASC, si.id ASC
        LIMIT ${MAX_ITEMS + 1}
      `);
      if (result.rows.length > MAX_ITEMS) throw new Error("OFFLINE_OPENING_STOCK_SCOPE_TOO_LARGE");

      const groups = new Map<
        number,
        {
          id: number;
          code: string;
          name: string;
          itemCount: number;
          opening: { quantity: number };
          closing: { quantity: number };
          items: Array<{
            id: number;
            code: string;
            name: string;
            uom: string;
            opening: { quantity: number };
            closing: { quantity: number };
          }>;
        }
      >();
      for (const row of result.rows) {
        const opening = toInventoryDecimal(row.opening_quantity);
        const closing = toInventoryDecimal(row.closing_quantity);
        let group = groups.get(Number(row.group_id));
        if (!group) {
          group = {
            id: Number(row.group_id),
            code: String(row.group_code),
            name: String(row.group_name),
            itemCount: 0,
            opening: { quantity: 0 },
            closing: { quantity: 0 },
            items: [],
          };
          groups.set(group.id, group);
        }
        group.items.push({
          id: Number(row.item_id),
          code: String(row.item_code),
          name: String(row.item_name),
          uom: String(row.item_uom),
          opening: { quantity: opening.toNumber() },
          closing: { quantity: closing.toNumber() },
        });
        group.itemCount += 1;
        group.opening.quantity = addInventoryValues(group.opening.quantity, opening).toNumber();
        group.closing.quantity = addInventoryValues(group.closing.quantity, closing).toNumber();
      }
      const groupRows = [...groups.values()];
      return {
        basisVersion: OFFLINE_OPENING_STOCK_BASIS,
        companyId,
        locationIds: [...locationIds],
        capturedAt: new Date().toISOString(),
        revision,
        complete: true as const,
        totalGroups: groupRows.length,
        totalItems: result.rows.length,
        groups: groupRows,
        grandTotal: {
          opening: { quantity: addInventoryValues(...groupRows.map((group) => group.opening.quantity)).toNumber() },
          closing: { quantity: addInventoryValues(...groupRows.map((group) => group.closing.quantity)).toNumber() },
        },
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  );
}
