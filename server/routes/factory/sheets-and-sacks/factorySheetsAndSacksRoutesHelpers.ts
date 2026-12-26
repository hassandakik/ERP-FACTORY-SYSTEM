// Extracted from ./factorySheetsAndSacksRoutes.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { pool } from "../../../db";
import { lineAmount, toMoney, type MoneyInput } from "../../../lib/money";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

export function getFactoryCompanyId(req: import("express").Request): number | null {
  return resolveActiveCompanyId(req);
}

export async function hasWriteAccess(req: import("express").Request, companyId: number): Promise<boolean> {
  const role = req.user?.role;
  if (hasRolePermission(role, "company.privileged")) return true;
  const userId = req.user?.id;
  if (!userId) return false;
  const { rows } = await pool.query(
    `SELECT 1 FROM factory_user_page_access WHERE user_id = $1 AND company_id = $2 AND page_key = 'factory/sheets-sacks'`,
    [userId, companyId]
  );
  return rows.length > 0;
}

export async function insertLog(
  client: import("pg").PoolClient,
  companyId: number,
  itemId: number,
  itemName: string,
  itemType: string,
  action: "IN" | "OUT" | "ADJUST",
  pieces: number,
  packs: number | null,
  unitPrice: MoneyInput,
  notes: string | null
) {
  // Exact decimal strings: the column rounds once, not a float product that may sit below a half cent.
  const price = toMoney(unitPrice);
  const totalValue = lineAmount(pieces, price).toFixed();
  await client.query(
    `INSERT INTO factory_sheets_sacks_log
       (company_id, item_id, item_name, item_type, action, pieces, packs, unit_price, total_value, notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [companyId, itemId, itemName, itemType, action, pieces, packs, price.toFixed(), totalValue, notes]
  );
}
