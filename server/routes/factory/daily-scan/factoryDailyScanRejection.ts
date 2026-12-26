// Extracted from ./factoryDailyScanRoutes.ts
import type { Response } from "express";
import { errorFacts } from "@shared/errorFacts";
import { pool } from "../../../db";
import { repeatedScan, type EarlierScan } from "../../../services/factory/scanHistory";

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
      facts: errorFacts({ bale: reference, date: requestedScanDate }),
      message: requestedScanDate
        ? `Bale ${reference} was not produced on ${requestedScanDate}`
        : `Bale ${reference} was not found in production`,
    });
  }
  const day = requestedScanDate ?? baleCheck.rows[0].stock_entry_date;
  const earlier = await pool.query<EarlierScan>(
    `SELECT s.reference_number, s.article_code,
            to_char(s.scanned_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI "UTC"') AS scanned_at, u.username AS scanned_by FROM factory_daily_bale_scans s
       LEFT JOIN users u ON u.id = s.scanned_by_user_id
      WHERE s.company_id = $1 AND s.scan_date = $2::date AND s.reference_number = $3
      LIMIT 1`,
    [String(companyId), day, reference]
  );
  return res.status(409).json(repeatedScan(reference, earlier.rows[0], day));
}
