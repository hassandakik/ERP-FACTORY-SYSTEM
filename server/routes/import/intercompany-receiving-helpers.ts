import type { Request } from "express";
import { IntercompanyEditError, type EditIdentity } from "../../services/intercompany/tradeSync";
import { isPrivilegedRole } from "../../lib/privilegedRoles";

export function actor(req: Request): EditIdentity {
  const initiatingCompanyId = Number(req.session.currentCompanyId);
  if (
    !Number.isSafeInteger(initiatingCompanyId) ||
    initiatingCompanyId < 1 ||
    !req.session.userId ||
    !isPrivilegedRole(String(req.session.currentRole))
  ) {
    throw new IntercompanyEditError("IC_PHASE5_FORBIDDEN", "Owner, Admin or Developer membership required", 403);
  }
  return {
    initiatingCompanyId,
    actorUserId: String(req.session.userId),
    actorRole: String(req.session.currentRole),
  };
}
