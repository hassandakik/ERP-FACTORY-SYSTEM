// Extracted from ./balesFinalizeRoutes.ts
import type { Request, Response } from "express";
import { isFactorySessionLocation } from "../../../services/helpers/companyOwnership";
import { checkFactoryAdmin } from "../helpers/_helpers";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

export async function validateFinalizeRequest(req: Request, res: Response) {
  if (!checkFactoryAdmin(req, res)) return { done: true as const, value: undefined };
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const { pressingBatchId, scannedBaleIds, erpLocationId, mixBatchId } = req.body;

  if (!pressingBatchId || !scannedBaleIds || !erpLocationId || !mixBatchId) {
    return {
      done: true as const,
      value: res
        .status(400)
        .json({ message: "pressingBatchId, scannedBaleIds, erpLocationId, and mixBatchId are required" }),
    };
  }
  if (!(await isFactorySessionLocation(req.session, erpLocationId))) {
    return { done: true as const, value: res.status(400).json({ message: "Location not found" }) };
  }
  return { done: false as const, companyId, pressingBatchId, scannedBaleIds, erpLocationId, mixBatchId };
}
