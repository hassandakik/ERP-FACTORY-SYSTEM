// Extracted from ./productionBonusCheckoutRoutes.ts to keep that module under the source-size cap.
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Request } from "express";

export const allowed = (req: Request) =>
  ["Admin", "Owner"].includes(String(req.session.currentRole || req.user?.role || ""));

export const company = (req: Request) => resolveActiveCompanyId(req);

export const actor = (req: Request) => ({
  userId: String(req.session.userId || ""),
  username: String(req.session.username || req.session.userId || ""),
});
