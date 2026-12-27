import type { Request } from "express";
import { requestRole } from "../../services/accounting/account/accountHistoryPolicy";
import { SupplierRouteError } from "../../services/suppliers/supplierErrors";
import { getSessionUserId } from "../../lib/requestContext";
import type { SupplierAuditActor } from "../../services/suppliers/supplierInput";

export function getActiveSupplierCompanyId(req: Request): number {
  const companyId = Number(req.session?.currentCompanyId);
  if (!Number.isInteger(companyId) || companyId <= 0) {
    throw new SupplierRouteError(400, "No company selected");
  }
  return companyId;
}

export function enforceSupplierCompanyQuery(req: Request, companyId: number): void {
  if (req.query.companyId == null) return;

  const requestedCompanyId = Number(req.query.companyId);
  if (!Number.isInteger(requestedCompanyId) || requestedCompanyId !== companyId) {
    throw new SupplierRouteError(403, "Supplier access is limited to the active company");
  }
}

export function getSupplierAuditActor(req: Request): SupplierAuditActor {
  return {
    userId: getSessionUserId(req),
    username: req.session.username || "unknown",
    role: requestRole(req),
  };
}
