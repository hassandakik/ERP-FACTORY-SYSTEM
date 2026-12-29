// Full offline mode (Phase A): keeps an INSTALLED change feed in step with the
// schema. `migrate.mjs deploy` calls it after the migrations of a release, as
// the schema owner. It does nothing where the feed was never installed.
import { loadPcSyncPolicy, readPublicSchema, resolvePcSyncPolicy } from "../../server/offline/pcSync/tablePolicy.mjs";
import { readPrimaryKeys, renderChangeFeedInstallSql } from "./changeFeedSql.mjs";

/**
 * @param {{ query: Function }} client connected as the schema owner
 * @returns {Promise<"not-installed" | "current" | "refreshed">}
 */
export async function refreshChangeFeed(client) {
  const { rows: found } = await client.query("SELECT to_regclass('pc_sync.install_info') IS NOT NULL AS installed");
  if (!found[0].installed) return "not-installed";
  const { rows } = await client.query("SELECT sql_sha256, schema_version, granted_to FROM pc_sync.install_info WHERE id = 1");
  const before = rows[0];
  if (!before) return "not-installed";
  const { rules, problems } = resolvePcSyncPolicy(loadPcSyncPolicy(), await readPublicSchema(client));
  if (problems.length) throw new Error(`config/pc-sync-table-policy.json: ${problems.join("; ")}`);
  const sql = renderChangeFeedInstallSql(rules, await readPrimaryKeys(client), {
    grantTo: before.granted_to ?? undefined,
  });
  const { rows: version } = await client.query("SELECT pc_sync.database_schema_version() AS version");
  if (sql.includes(before.sql_sha256) && version[0].version === before.schema_version) return "current";
  await client.query("SET lock_timeout = '5s'");
  try {
    await client.query(sql);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    await client.query("RESET lock_timeout").catch(() => undefined);
  }
  return "refreshed";
}
