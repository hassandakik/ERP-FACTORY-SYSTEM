// Extracted from ./productionPositionPlannerRoutes.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

export function companyIdFor(req: import("express").Request): number | null {
  return resolveActiveCompanyId(req);
}
