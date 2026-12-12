// Extracted from ./factoryDailyScanRoutes.ts
import type { Response } from "express";
import { pool } from "../../../db";

/**
 * A manual Daily Scan insert that wrote no row is either a bale that was not
 * produced (on the requested day) or a duplicate scan; one small discriminator
 * query tells them apart.
 */
export async function respondToRejectedDailyScan(
  res: Response,
  companyId: number,
  requestedScanDate: string | null,
  reference: string
) {
  const baleCheck = await pool.query(
    `SELECT stock_entry_date::text AS stock_entry_date
           FROM factory_bales
           WHERE company_id = $1
             AND ($2::date IS NULL OR stock_entry_date = $2::date)
             AND reference_number = $3
             AND deleted_at IS NULL
           LIMIT 1`,
    [companyId, requestedScanDate, reference]
  );
  if (!baleCheck.rowCount) {
    return res.status(422).json({
      message: requestedScanDate
        ? `Bale ${reference} was not produced on ${requestedScanDate}`
        : `Bale ${reference} was not found in production`,
    });
  }
  return res.status(409).json({ message: "This bale has already been scanned for this day" });
}
