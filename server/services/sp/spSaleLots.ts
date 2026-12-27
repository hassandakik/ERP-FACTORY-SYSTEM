import type { DbTransaction } from "../../db";
import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { parseMoneyInput, toMoney } from "../../lib/money";
import { resultRows } from "../../lib/queryResult";
import { z } from "zod";
import type { RequestSchemas } from "../../lib/validateRequest";
import { amountish, numberish, spWriteFields } from "../../routes/sp/request-schemas/spRequestSchemas";

/** A request or row number as parseFloat read it, exact (0 when it does not parse). */
export const num = (value: unknown): Decimal =>
  parseMoneyInput(typeof value === "number" ? value : String(value ?? "0")) ?? toMoney(0);

export const createSpSaleInput = {
  body: z.strictObject({
    ...spWriteFields,
    saleDate: z.string().nullable().optional(),
    customerName: z.string().nullable().optional(),
    saleLines: z
      .array(
        z.strictObject({
          stockItemId: numberish.nullable().optional(),
          articleCode: z.union([z.string(), z.number()]).nullable().optional(),
          qtySold: amountish.nullable().optional(),
          salePricePerUnit: amountish.nullable().optional(),
        })
      )
      .optional(),
    bankAccountId: numberish.nullable().optional(),
    paymentAccountType: z.string().nullable().optional(),
    paymentAccountId: numberish.nullable().optional(),
    notes: z.string().nullable().optional(),
  }),
} satisfies RequestSchemas;

type SpSaleLotRow = {
  id: number;
  article_code: string;
  description: string | null;
  stock_item_id: number | null;
} & Record<string, unknown>;

/** Oldest lots first, by stock item or by article code when the line has none. */
export async function lockFifoLotsTx(
  tx: DbTransaction,
  stockItemId: number | null,
  companyId: number,
  articleCode: string | null
) {
  // ── FIFO lot selection (server-side) ──────────────────────────────
  let lotsQuery: unknown;
  if (stockItemId) {
    lotsQuery = await tx.execute(
      sql`SELECT * FROM sp_stock_movements
                  WHERE company_id = ${companyId} AND stock_item_id = ${stockItemId} AND qty_remaining > 0
                  ORDER BY created_at ASC, id ASC FOR UPDATE`
    );
  } else {
    lotsQuery = await tx.execute(
      sql`SELECT * FROM sp_stock_movements
                  WHERE company_id = ${companyId} AND article_code = ${articleCode} AND qty_remaining > 0
                  ORDER BY created_at ASC, id ASC FOR UPDATE`
    );
  }

  return resultRows<SpSaleLotRow>(lotsQuery);
}
