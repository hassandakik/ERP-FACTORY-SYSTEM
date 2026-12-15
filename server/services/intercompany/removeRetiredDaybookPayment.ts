import { pool } from "../../db";
import { removeRetiredLocalChargeSql } from "./retiredLocalChargeDaybook";

/**
 * Records the Daybook removal of a reversed intercompany payment (an
 * append-only event, never a second GL reversal). True when one was removed.
 */
export async function removeRetiredPaymentFromDaybook(
  companyId: number,
  voucherId: number,
  userId: string
): Promise<boolean> {
  const removed = await pool.query(removeRetiredLocalChargeSql, [companyId, voucherId, userId]);
  return removed.rows.length > 0;
}
