// Full offline mode (Phase A3): the PC-only bookkeeping schemaUpgrade.mjs uses.

const UPGRADE_SQL = `
CREATE TABLE IF NOT EXISTS pc_local.table_shapes (table_name text PRIMARY KEY, shape text NOT NULL);
-- Changes below this transaction are already in the copy of the table.
ALTER TABLE pc_local.copy_progress ADD COLUMN IF NOT EXISTS from_txid text;`;

export async function prepareSchemaUpgrade(local) {
  await local.query(UPGRADE_SQL);
  // A dropped table has nothing left to put back.
  await local.query("DELETE FROM pc_local.local_writes WHERE to_regclass(format('public.%I', table_name)) IS NULL");
}
