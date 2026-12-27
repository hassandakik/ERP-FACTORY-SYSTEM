import { pool } from "../../../db";

interface ClearGroundScanItemsInput {
  locVal: number | null;
  companyId: number;
}

export async function clearGroundScanItems({ locVal, companyId }: ClearGroundScanItemsInput) {
  if (locVal !== null) {
    await pool.query(`DELETE FROM factory_ground_scan_items WHERE company_id=$1 AND location_id=$2`, [
      companyId,
      locVal,
    ]);
  } else {
    // All locations is its own scan list, not a union of named locations.
    await pool.query(`DELETE FROM factory_ground_scan_items WHERE company_id=$1 AND location_id IS NULL`, [companyId]);
  }
  return { success: true };
}
