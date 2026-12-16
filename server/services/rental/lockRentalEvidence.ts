import { sql } from "drizzle-orm";
import { type DbTransaction } from "../../db";
export async function lockRentalEvidence(tx: DbTransaction, ids: readonly number[]) {
  // Payment allocation uses the same contract advisory lock.
  for (const id of ids) await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"rental-contract:13:" + id}))`);
  const idList = sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `
  );
  await tx.execute(sql`SELECT id FROM property_contracts WHERE id IN (${idList}) ORDER BY id FOR UPDATE`);
  await tx.execute(sql`SELECT id FROM property_monthly_ledger WHERE contract_id IN (${idList}) ORDER BY id FOR UPDATE`);
  await tx.execute(sql`SELECT id FROM property_payments WHERE contract_id IN (${idList}) ORDER BY id FOR UPDATE`);
}
