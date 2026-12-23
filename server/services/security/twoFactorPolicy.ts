// Authenticator setup is not required on first sign-in by default, even in production.
// Explicit role requirements and existing enrollments still apply.
export function twoFactorRequiredRoles(env: NodeJS.ProcessEnv = process.env): Set<string> {
  const configured = env.TWO_FACTOR_REQUIRED_ROLES;
  if (configured === undefined) return new Set();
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
