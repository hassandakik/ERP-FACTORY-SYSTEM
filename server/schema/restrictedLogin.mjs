/**
 * The restricted database login, switched on by DATABASE_RESTRICTED_LOGIN=1.
 *
 * DATABASE_URL keeps naming the schema owner. The release step
 * (scripts/db/migrate.mjs deploy) creates the login `erp_app_login`, a member
 * of erp_app, and the server replaces its own DATABASE_URL with that login
 * before it opens a connection. Removing the setting and restarting returns to
 * the owner. docs/engineering/database-runtime-role.md
 *
 * The login's password is derived from the owner's, so it is stored nowhere,
 * an old and a new instance agree on it during a deploy, and it changes with
 * the owner's password. The owner's cannot be worked out from it.
 */
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import process from "node:process";

export const RESTRICTED_LOGIN = "erp_app_login";
export const RESTRICTED_ROLE = "erp_app";
const SCRAM_ITERATIONS = 4096;

export function restrictedLoginRequested(env = process.env) {
  return ["1", "true"].includes(String(env.DATABASE_RESTRICTED_LOGIN ?? "").toLowerCase());
}

function restrictedPassword(ownerUrl) {
  const ownerPassword = decodeURIComponent(new URL(ownerUrl).password);
  if (!ownerPassword) throw new Error("DATABASE_RESTRICTED_LOGIN needs a connection string with the owner's password");
  return createHmac("sha256", ownerPassword).update(`${RESTRICTED_LOGIN}:v1`).digest("hex");
}

/** The same server, database and options as `ownerUrl`, as the restricted login. */
export function restrictedConnectionString(ownerUrl) {
  const url = new URL(ownerUrl);
  url.password = restrictedPassword(ownerUrl);
  url.username = RESTRICTED_LOGIN;
  return url.toString();
}

/** PostgreSQL's stored form of a password: the password itself never reaches a server log. */
function scramVerifier(password) {
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password, salt, SCRAM_ITERATIONS, 32, "sha256");
  const sign = (label) => createHmac("sha256", salted).update(label).digest();
  const storedKey = createHash("sha256").update(sign("Client Key")).digest("base64");
  const serverKey = sign("Server Key").toString("base64");
  return `SCRAM-SHA-256$${SCRAM_ITERATIONS}:${salt.toString("base64")}$${storedKey}:${serverKey}`;
}

/**
 * Create or refresh the login. Runs as the owner, which needs CREATEROLE.
 * @param {{ query: Function }} client
 * @param {string} ownerUrl
 */
export async function ensureRestrictedLogin(client, ownerUrl) {
  const verifier = scramVerifier(restrictedPassword(ownerUrl));
  await client.query("BEGIN");
  try {
    const existing = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [RESTRICTED_LOGIN]);
    const verb = existing.rows.length ? "ALTER" : "CREATE";
    await client.query(`${verb} ROLE ${RESTRICTED_LOGIN} LOGIN INHERIT PASSWORD '${verifier}'`);
    await client.query(`GRANT ${RESTRICTED_ROLE} TO ${RESTRICTED_LOGIN}`);
    const { rows } = await client.query(
      `SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication AS privileged,
              ARRAY(SELECT g.rolname::text FROM pg_auth_members m JOIN pg_roles g ON g.oid = m.roleid
                     WHERE m.member = r.oid) AS member_of
         FROM pg_roles r WHERE rolname = $1`,
      [RESTRICTED_LOGIN]
    );
    if (rows[0].privileged || rows[0].member_of.some((role) => role !== RESTRICTED_ROLE)) {
      throw new Error(`${RESTRICTED_LOGIN} has more rights than ${RESTRICTED_ROLE}; it must be a restricted login`);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {
      // ROLLBACK fails only if the connection is gone; the original error is rethrown.
    });
    throw error;
  }
}

/** Point this process at the restricted login, and refuse to start as anything less restricted. */
export function switchToRestrictedLogin(env = process.env) {
  if (!restrictedLoginRequested(env)) return;
  const ownerUrl = env.MIGRATION_DATABASE_URL || env.DATABASE_URL;
  if (!ownerUrl) throw new Error("DATABASE_RESTRICTED_LOGIN requires DATABASE_URL");
  env.DATABASE_URL = restrictedConnectionString(ownerUrl);
  env.DATABASE_REQUIRE_RESTRICTED_ROLE = "1";
  delete env.MIGRATION_DATABASE_URL;
}
