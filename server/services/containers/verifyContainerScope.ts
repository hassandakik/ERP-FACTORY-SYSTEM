import { pool } from "../../db";
export async function verifyContainerScope(requestedContainerIds: number[], companyId: number, supplierId: number) {
  if (requestedContainerIds.length === 0) {
    return "Select at least one OTW container";
  }

  const scopedContainers = await pool.query(
    `
          SELECT id
          FROM containers
          WHERE id = ANY($1::int[])
            AND company_id = $2
            AND supplier_id = $3
            AND status = 'OTW'
        `,
    [requestedContainerIds, companyId, supplierId]
  );
  if (scopedContainers.rows.length !== requestedContainerIds.length) {
    return "One or more selected containers are invalid for this supplier/company";
  }

  return null;
}
