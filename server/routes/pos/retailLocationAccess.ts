import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request, Response } from "express";
import { isRetailManagerRole } from "../../services/pos/retailCheckoutPolicy";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { assignedRetailLocations } from "../../services/pos/retailLocationAccess";

/** A specific company-role assignment takes precedence over the legacy transfer scope.
 * Without it, managers may transfer company-wide and other roles use their assigned stores. */
export async function retailAllowedLocationIds(req: Request, companyId: number): Promise<Set<number> | null> {
  const context = await getActiveCompanyPermissionContext(req);
  if (context.companyId !== companyId) return new Set();
  if (context.assignedLocationId !== null) return new Set([context.assignedLocationId]);
  if (isRetailManagerRole(context.role)) return null;
  return assignedRetailLocations(context.userId, companyId);
}

/** Refusal message when any of the locations is outside the user's assignments, else null. */
export async function retailLocationRefusal(
  req: Request,
  companyId: number,
  locationIds: number[]
): Promise<string | null> {
  const allowed = await retailAllowedLocationIds(req, companyId);
  if (!allowed || locationIds.every((id) => allowed.has(id))) return null;
  return "You are not assigned to this Retail location";
}

/** Apply a company role's explicit assignment before accessing location-specific stock or sales.
 * Older POS accounts can have multiple user_locations rows instead of a single assignment. */
export async function requireRetailLocationScope(
  req: Request,
  res: Response,
  companyId: number,
  locationId?: number | null
) {
  const context = await getActiveCompanyPermissionContext(req);
  if (context.companyId !== companyId) {
    res.status(403).json({ message: "The active Retail company has changed." });
    return null;
  }
  let locations: Set<number> | null = null;
  if (context.assignedLocationId !== null) locations = new Set([context.assignedLocationId]);
  else if (hasRolePermission(context.role, "pos.terminal"))
    locations = await assignedRetailLocations(context.userId, companyId);
  if (locations && (locations.size === 0 || (locationId != null && !locations.has(locationId)))) {
    res.status(403).json({ message: "You are not assigned to this Retail location" });
    return null;
  }
  return { role: context.role, locations: locations ? [...locations] : null };
}
