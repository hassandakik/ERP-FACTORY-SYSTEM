/**
 * Who must use a second factor to sign in.
 *
 * By default, in production, anyone who holds an Owner, Admin or Developer
 * role in any company: those accounts can change money, stock, users and
 * permissions. Anyone who has enrolled an authenticator app is always asked
 * for it, whatever their role.
 *
 * TWO_FACTOR_REQUIRED_ROLES overrides the role list: a comma-separated list
 * of roles, or "none" to require it of no role (enrolled users are still
 * asked). It is the recovery switch if, for example, the encryption key is
 * lost. Outside production the default is "none", so development and test
 * sign-ins are unchanged unless the variable is set.
 *
 * Read as a direct process.env access so scripts/verify-env-documentation.mjs
 * can see it.
 */
export const DEFAULT_TWO_FACTOR_ROLES = ["Owner", "Admin", "Developer"] as const;

export function twoFactorRequiredRoles(env: NodeJS.ProcessEnv = process.env): Set<string> {
  const configured = env.TWO_FACTOR_REQUIRED_ROLES;
  if (configured === undefined) {
    return new Set(env.NODE_ENV === "production" ? DEFAULT_TWO_FACTOR_ROLES : []);
  }
  const trimmed = configured.trim();
  if (trimmed === "" || trimmed.toLowerCase() === "none") return new Set();
  return new Set(
    trimmed
      .split(",")
      .map((role) => role.trim())
      .filter(Boolean)
  );
}

export function isTwoFactorRequired(
  input: { roles: Iterable<string | null | undefined>; enrolled: boolean },
  env: NodeJS.ProcessEnv = process.env
): boolean {
  if (input.enrolled) return true;
  const required = twoFactorRequiredRoles(env);
  if (required.size === 0) return false;
  for (const role of input.roles) if (role && required.has(role)) return true;
  return false;
}
