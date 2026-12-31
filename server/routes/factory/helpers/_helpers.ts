import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
/**
 * Inline helper for destructive POST handlers that need admin access.
 * Returns true if the request is allowed; returns false and sends 403 if not.
 * Use in POST handlers that aren't covered by the global PUT/PATCH/DELETE guard:
 *   if (!checkFactoryAdmin(req, res)) return;
 */
export function checkFactoryAdmin(req: import("express").Request, res: import("express").Response): boolean {
  const role = req.session?.currentRole as string | undefined;
  if (hasRolePermission(role, "system.admin")) return true;
  const overrideUntil = req.session?.factoryAdminOverrideUntil;
  if (overrideUntil && Date.now() < overrideUntil) return true;
  res.status(403).json({
    message: "Admin authorization required for this action.",
    requiresAdminOverride: true,
  });
  return false;
}
