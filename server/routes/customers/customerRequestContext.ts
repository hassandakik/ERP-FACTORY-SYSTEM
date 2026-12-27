import type { Request } from "express";
import { requestRole } from "../../services/accounting/account/accountHistoryPolicy";
import { CustomerRouteError } from "../../services/customers/customerErrors";
import { getSessionUserId } from "../../lib/requestContext";
import type { CustomerAuditActor } from "../../services/customers/customerInput";

export function getActiveCustomerCompanyId(req: Request): number {
  const companyId = Number(req.session?.currentCompanyId);
  if (!Number.isInteger(companyId) || companyId <= 0) {
    throw new CustomerRouteError(400, "No company selected");
  }
  return companyId;
}

export function getCustomerAuditActor(req: Request): CustomerAuditActor {
  return {
    userId: getSessionUserId(req),
    username: req.session.username || "unknown",
    role: requestRole(req),
  };
}
