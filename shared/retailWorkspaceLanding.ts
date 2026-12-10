import { isExistingRecordReadOnlyRole } from "./createOnlyRolePolicy";

/** Startup-safe Retail destination policy; do not import the ERP feature catalog/schema here. */
export function retailWorkspaceLandingPath(role: string | null | undefined): string {
  if (role === "POS") return "/retail/pos";
  return isExistingRecordReadOnlyRole(role) ? "/retail/inventory" : "/financial-overview";
}
