/**
 * Rows of the Supplier Partner tracking import: writes one, and puts it back.
 * Only logistics metadata; column names come from the fixed list below.
 */
import { sql } from "drizzle-orm";
import type { ImportUndoChange } from "@shared/schema";
import type { DbTransaction } from "../db";
import { firstRow } from "../lib/queryResult";

export const SP_IMPORT_COLUMNS = {
  status: "status",
  shopName: "shop_name",
  eta: "eta",
  transporter: "transporter",
  transportFee: "transport_fee",
  numberPlate: "number_plate",
  trackingLocation: "tracking_location",
  borderDate: "border_date",
  agent: "agent",
  dutyFee: "duty_fee",
  docReceived: "doc_received",
  trackingDescription: "tracking_description",
  blDocs: "bl_docs",
  docsSentDate: "docs_sent_date",
  trackingLink: "tracking_link",
  freightStatus: "freight_status",
} as const;

/** Writes one sheet row and returns what it replaced. A refused row leaves the rest of the import standing. */
export async function applySpTrackingRow(
  importTx: DbTransaction,
  companyId: number,
  id: number,
  patch: Record<string, unknown>,
  fields: Array<keyof typeof SP_IMPORT_COLUMNS>
): Promise<Record<string, unknown>> {
  const assignments = fields.map(
    (field) => sql`${sql.identifier(SP_IMPORT_COLUMNS[field])} = ${patch[field] as string | boolean | null}`
  );
  return importTx.transaction(async (tx) => {
    const prior = firstRow<Record<string, unknown>>(
      await tx.execute(sql`
        SELECT * FROM sp_container_git_tracking WHERE container_id = ${id} AND company_id = ${companyId} LIMIT 1
      `)
    );
    await tx.execute(sql`INSERT INTO sp_container_git_tracking (container_id, company_id)
      VALUES (${id}, ${companyId}) ON CONFLICT (container_id) DO NOTHING`);
    await tx.execute(sql`UPDATE sp_container_git_tracking SET ${sql.join(assignments, sql`, `)},
      updated_at = now() WHERE container_id = ${id} AND company_id = ${companyId}`);
    if (!prior) return { __spTrackingNotExisting: true };
    return Object.fromEntries(
      fields.map((field) => [SP_IMPORT_COLUMNS[field], prior[SP_IMPORT_COLUMNS[field]] ?? null])
    );
  });
}

/** Puts back what applySpTrackingRow replaced. */
export async function revertSpTrackingRow(tx: DbTransaction, companyId: number, { id, prevData }: ImportUndoChange) {
  if (prevData.__spTrackingNotExisting === true) {
    await tx.execute(
      sql`DELETE FROM sp_container_git_tracking WHERE container_id = ${id} AND company_id = ${companyId}`
    );
    return;
  }
  const assignments = Object.values(SP_IMPORT_COLUMNS)
    .filter((column) => column in prevData)
    .map((column) => sql`${sql.identifier(column)} = ${prevData[column] as string | boolean | null}`);
  if (assignments.length === 0) return;
  await tx.execute(sql`UPDATE sp_container_git_tracking SET ${sql.join(assignments, sql`, `)}, updated_at = now()
    WHERE container_id = ${id} AND company_id = ${companyId}`);
}
