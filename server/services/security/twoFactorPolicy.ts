// Owner decision (2026-12-23): authenticator sign-in is disabled by default.
// Explicit server-side opt-in restores enrolled-account and role enforcement.
export function isTwoFactorEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return ["1", "true"].includes(env.TWO_FACTOR_ENABLED?.trim().toLowerCase() ?? "");
}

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
  if (!isTwoFactorEnabled(env)) return false;
  if (input.enrolled) return true;
  const required = twoFactorRequiredRoles(env);
  if (required.size === 0) return false;
  for (const role of input.roles) if (role && required.has(role)) return true;
  return false;
}
