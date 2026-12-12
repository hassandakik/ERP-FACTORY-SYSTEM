// Extracted from ./factorySheetsAndSacksRoutes.ts (Sheets & Sacks item row queries).
import type { PoolClient } from "pg";
import type { z } from "zod";
import { pool } from "../../../db";
import type { createItemInput } from "./factorySheetsAndSacksRoutesSchemas";

const SELECT_COLS = `
  id, company_id AS "companyId", type, name, size,
  quantity, unit_price AS "unitPrice",
  pack_qty AS "packQty", pcs_per_pack AS "pcsPerPack",
  row_color AS "rowColor",
  notes, created_at AS "createdAt"
`;

type SheetsAndSacksItemBody = z.infer<typeof createItemInput.body>;

/** Validated numeric parameters of an item update (see itemNumbersStep1). */
type SheetsAndSacksItemNumbers = {
  quantityParam: number | null;
  unitPriceParam: number | null;
  packQtyParam: number | null;
  pcsPerPackParam: number | null;
};

export async function listSheetsAndSacksItems(companyId: number) {
  return pool.query(
    `SELECT ${SELECT_COLS}
         FROM factory_sheets_sacks
         WHERE company_id = $1
         ORDER BY type, name`,
    [companyId]
  );
}

export async function insertSheetsAndSacksItem(client: PoolClient, companyId: number, body: SheetsAndSacksItemBody) {
  const { type, name, size, quantity, unitPrice, packQty, pcsPerPack, rowColor, notes } = body;
  const { rows } = await client.query(
    `INSERT INTO factory_sheets_sacks
             (company_id, type, name, size, quantity, unit_price, pack_qty, pcs_per_pack, row_color, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           RETURNING ${SELECT_COLS}`,
    [
      companyId,
      type,
      name,
      size || null,
      quantity || 0,
      unitPrice || 0,
      packQty != null ? parseInt(packQty as string) : null,
      pcsPerPack != null ? parseInt(pcsPerPack as string) : null,
      rowColor || null,
      notes || null,
    ]
  );
  return rows[0];
}

export async function updateSheetsAndSacksItem(
  id: number,
  companyId: number,
  body: SheetsAndSacksItemBody,
  numbers: SheetsAndSacksItemNumbers
) {
  const { type, name, size, rowColor, notes } = body;
  const { quantityParam, unitPriceParam, packQtyParam, pcsPerPackParam } = numbers;
  return pool.query(
    `UPDATE factory_sheets_sacks
         SET type         = COALESCE($1, type),
             name         = COALESCE($2, name),
             size         = $3,
             quantity     = COALESCE($4, quantity),
             unit_price   = COALESCE($5, unit_price),
             pack_qty     = $6,
             pcs_per_pack = $7,
             row_color    = $8,
             notes        = $9
         WHERE id = $10 AND company_id = $11
         RETURNING ${SELECT_COLS}`,
    [
      type || null,
      name || null,
      size || null,
      quantityParam,
      unitPriceParam,
      packQtyParam,
      pcsPerPackParam,
      rowColor || null,
      notes || null,
      id,
      companyId,
    ]
  );
}

/** Writes a restocked or deducted quantity (and pack count) inside the caller's locking transaction. */
export async function writeSheetsAndSacksStock(
  client: PoolClient,
  id: number,
  companyId: number,
  newQty: string,
  newPackQty: number | null
) {
  return client.query(
    `UPDATE factory_sheets_sacks
           SET quantity = $1, pack_qty = $2
           WHERE id = $3 AND company_id = $4
           RETURNING ${SELECT_COLS}`,
    [newQty, newPackQty, id, companyId]
  );
}
