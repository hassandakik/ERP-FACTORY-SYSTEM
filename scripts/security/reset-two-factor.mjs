#!/usr/bin/env node
/**
 * Removes a user's authenticator-app enrolment and recovery codes, so they set
 * up two-step verification again at their next sign-in. For a lost phone with
 * no recovery codes left, or after TWO_FACTOR_ENCRYPTION_KEY (or the
 * SESSION_SECRET it falls back to) was changed.
 *
 * Run by an operator with database access; it is deliberately not an API.
 *
 *   DATABASE_URL=... node scripts/security/reset-two-factor.mjs <username>
 *   DATABASE_URL=... node scripts/security/reset-two-factor.mjs --all   # everyone (after a key change)
 */
import pg from "pg";
import { resolveDatabaseSsl } from "../../server/lib/databaseSsl.mjs";

const target = process.argv[2];
if (!target) {
  console.error("Usage: node scripts/security/reset-two-factor.mjs <username> | --all");
  process.exit(2);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required.");
  process.exit(2);
}

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: resolveDatabaseSsl(process.env.DATABASE_URL),
});
await client.connect();
try {
  await client.query("BEGIN");
  let userIds;
  if (target === "--all") {
    userIds = (await client.query("SELECT user_id FROM user_two_factor")).rows.map((row) => row.user_id);
  } else {
    const found = await client.query("SELECT id FROM users WHERE lower(username) = lower($1)", [target]);
    if (found.rows.length !== 1) throw new Error(`No single user named "${target}".`);
    userIds = [found.rows[0].id];
  }
  await client.query("DELETE FROM user_two_factor_recovery_codes WHERE user_id = ANY($1::varchar[])", [userIds]);
  const removed = await client.query("DELETE FROM user_two_factor WHERE user_id = ANY($1::varchar[])", [userIds]);
  await client.query("COMMIT");
  console.log(`Two-step verification reset for ${removed.rowCount} user(s). They set it up again at next sign-in.`);
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end();
}
