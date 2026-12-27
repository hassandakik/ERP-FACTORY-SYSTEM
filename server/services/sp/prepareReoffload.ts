import { db } from "../../db";
import { sql } from "drizzle-orm";
import { firstRow, resultRows } from "../../lib/queryResult";

interface PrepareReoffloadInput {
  containerId: number;
  companyId: number;
}

export function prepareReoffload({ containerId, companyId }: PrepareReoffloadInput) {
  return db.transaction(async (tx) => {
    const containerResult = await tx.execute(sql`
        SELECT status
        FROM sp_containers
        WHERE id = ${containerId} AND company_id = ${companyId}
        FOR UPDATE
      `);
    const container = firstRow(containerResult);
    if (!container || container.status !== "open") return;

    const reversedRows = await tx.execute(sql`
        SELECT r.offload_id
        FROM sp_offload_reversals r
        JOIN sp_offloads o ON o.id = r.offload_id
        WHERE r.company_id = ${companyId}
          AND r.container_id = ${containerId}
          AND o.company_id = ${companyId}
        ORDER BY r.id
        FOR UPDATE OF o
      `);
    const reversedOffloadIds = (resultRows(reversedRows) ?? []).map((row) => Number(row.offload_id));
    if (reversedOffloadIds.length === 0) return;

    await tx.execute(sql`
        DELETE FROM sp_offload_charges c
        USING sp_offload_reversals r
        WHERE c.offload_id = r.offload_id
          AND c.company_id = ${companyId}
          AND r.company_id = ${companyId}
          AND r.container_id = ${containerId}
      `);
    await tx.execute(sql`
        DELETE FROM sp_offloads o
        USING sp_offload_reversals r
        WHERE o.id = r.offload_id
          AND o.company_id = ${companyId}
          AND r.company_id = ${companyId}
          AND r.container_id = ${containerId}
      `);
  });
}
