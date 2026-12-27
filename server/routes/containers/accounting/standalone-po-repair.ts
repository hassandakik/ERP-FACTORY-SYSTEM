import type { Express, NextFunction, Request, Response } from "express";
import { requireAuth } from "../../../auth";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { isPrivilegedRole } from "../../../lib/privilegedRoles";
import { repairStandalonePurchaseOrderAccounting } from "../../../services/containers/accounting/standalone-po-repair";

export async function standalonePoRepairBoundary(req: Request, res: Response, next: NextFunction) {
  if (req.method !== "POST") return next();

  const companyId = req.session.currentCompanyId;
  if (!companyId) return next();

  const role = req.user?.role;
  if (!role || !isPrivilegedRole(role)) return next();

  try {
    const repair = await repairStandalonePurchaseOrderAccounting(companyId);
    if (!repair.handled) return next();

    return res.json({
      scannedPOs: repair.scannedPOs,
      scannedContainers: 0,
      updatedLocalVouchers: repair.repairedStandaloneSupplierVouchers,
      updatedParentVouchers: 0,
      updatedFreightVouchers: 0,
      updatedContainerCharges: 0,
      updatedContainers: 0,
      repairedStandaloneSupplierVouchers: repair.repairedStandaloneSupplierVouchers,
      normalizedStandaloneParentFreight: repair.normalizedStandaloneParentFreight,
      skipped: repair.skipped,
      notFoundParentVouchers: [],
      missingParentFreightAccount: [],
      errors: repair.errors,
    });
  } catch (error: unknown) {
    logger.error("[StandalonePORepair] Fatal repair error", { error });
    return sendHttpError(res, error);
  }
}

export function registerStandalonePoRepairBoundary(app: Express) {
  // This mount is intentionally registered before the legacy sync-all route.
  // Standalone companies are handled here so that route cannot consult the
  // historical global parent and recreate the defect. Linked/root companies
  // fall through unchanged to the existing sync implementation.
  app.use("/api/containers/sync-all-vouchers", requireAuth, standalonePoRepairBoundary);
}
