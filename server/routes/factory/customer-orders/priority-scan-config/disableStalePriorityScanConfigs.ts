// Extracted from ./priorityScanConfigRoutes.ts to keep that module under the source-size cap.
import { hasRolePermissionIgnoringCase } from "@shared/accessControlV2RolePermissions";
import type { Request, Response } from "express";

export function canManagePriorityPosition(req: Request): boolean {
  const role = String(req.session.currentRole || req.session.role || req.user?.role || "").toLocaleLowerCase("en-US");
  return hasRolePermissionIgnoringCase(role, "company.privileged");
}

export function sendPriorityConflict(res: Response, constraint: string | null) {
  if (constraint === "copsc_active_color_unique") {
    return res.status(409).json({ message: "That color is already assigned to another active priority loading." });
  }
  if (constraint === "copsc_active_priority_unique") {
    return res.status(409).json({ message: "That priority is already assigned to another active priority loading." });
  }
  return res.status(409).json({ message: "Priority Scan configuration changed at the same time. Please try again." });
}
