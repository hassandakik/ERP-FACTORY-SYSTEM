import type { Request, Response, NextFunction } from "express";
import { requireActionAccess } from "../../lib/permissionMiddleware";
import { requireNonPOS } from "../../auth";
import { isChargedTransferDraft } from "../../services/inventory/chargedTransferDraftEdit";

const authorize = requireActionAccess("act_transfer_stock");

// Dispatch only. The transaction checks eligibility again under lock.
export async function authorizeDraftEdit(req: Request, res: Response, next: NextFunction) {
  try {
    const companyId = req.session.currentCompanyId;
    if (!companyId) return next();
    if (!(await isChargedTransferDraft(companyId, Number(req.params.id)))) return next();
    return requireNonPOS(req, res, (err?: unknown) => {
      if (err) return next(err);
      authorize(req, res, (failure?: unknown) => {
        if (failure) return next(failure);
        res.locals.chargedDraft = true;
        next();
      }).catch(next);
    });
  } catch (error) {
    return next(error);
  }
}
