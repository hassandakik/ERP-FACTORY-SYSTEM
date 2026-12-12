/**
 * Which database role is the application running as?
 *
 * Company-scope row security only binds a role that is not a superuser, does
 * not have BYPASSRLS and does not own the tables (0068 ENABLEs the policies
 * without FORCE; docs/engineering/database-runtime-role.md). The startup gate
 * reports the posture on every start. DATABASE_REQUIRE_RESTRICTED_ROLE=1 turns
 * an unrestricted posture into a refusal to start, for environments that have
 * completed the switch to the erp_app runtime role.
 */

/** @param {{ query: Function }} client */
export async function readRuntimeRolePosture(client) {
  const { rows } = await client.query(`
    SELECT current_user AS role,
           r.rolsuper AS superuser,
           r.rolbypassrls AS bypass_rls,
           (SELECT count(*)::int
              FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
               AND pg_has_role(current_user, c.relowner, 'USAGE')) AS owned_tables
      FROM pg_roles r
     WHERE r.rolname = current_user`);
  const row = rows[0];
  const posture = {
    role: row.role,
    superuser: row.superuser === true,
    bypassRls: row.bypass_rls === true,
    ownedTables: Number(row.owned_tables),
  };
  return { ...posture, restricted: !posture.superuser && !posture.bypassRls && posture.ownedTables === 0 };
}

/**
 * @param {{ role: string, superuser: boolean, bypassRls: boolean, ownedTables: number, restricted: boolean }} posture
 * @returns {{ level: "INFO" | "WARN" | "ERROR", message: string }}
 */
export function evaluateRuntimeRolePosture(posture, env = process.env) {
  if (posture.restricted) {
    return { level: "INFO", message: "Database runtime role is restricted; company-scope row security applies" };
  }
  const reasons = [
    posture.superuser && "superuser",
    posture.bypassRls && "BYPASSRLS",
    posture.ownedTables > 0 && `owns ${posture.ownedTables} tables`,
  ].filter(Boolean);
  const message =
    `Database runtime role ${posture.role} is not restricted (${reasons.join(", ")}): ` +
    "row security on non-FORCE'd tenant tables does not apply to it";
  const required = ["1", "true"].includes(String(env.DATABASE_REQUIRE_RESTRICTED_ROLE ?? "").toLowerCase());
  return { level: required ? "ERROR" : "WARN", message };
}
